import { Kafka } from "kafkajs";
import { TOPICS, type SubmissionCreatedEvent } from "@oj/shared";
import { parseSubmissionCreatedEvent } from "./validators/event.validator";



class PoisonError extends Error { };
class InfraError extends Error { };
class TransientError extends Error { };



const MAX_ATTEMPT = 4;
const sleep = (ms: number): Promise<void> => new Promise<void>(resolve => setTimeout(resolve, ms));


async function judgeWithRetry(event: SubmissionCreatedEvent) {

    for (let attempt = 1; attempt <= MAX_ATTEMPT; ++attempt) {

        try {

            return await judgeEvent(event);

        } catch (cause) {


            const error = cause instanceof Error
                ? cause
                : new Error(String(cause));

            if (
                error instanceof PoisonError
                || error instanceof InfraError
            ) {
                throw error;
            }


            //is this not infra failure ??? ........................
            if (!(error instanceof TransientError)) {
                throw new InfraError(`Unexpected error during judging`, { cause: error });
            }

            if (attempt == MAX_ATTEMPT) {
                throw new InfraError(`Judging failed after ${attempt} attempts `, { cause: error });
            }


            const backoff = 500 * 2 ** (attempt - 1);
            const jitter = Math.random() * 250;
            await sleep(backoff + jitter);
        }


    }

    throw new Error("Unreachable retry state");

};



const kafka = new Kafka({
    clientId: "oj-worker",
    brokers: process.env.KAFKA_BROKERS?.split(",") || ["localhost:9092"]
});

export const consumer = kafka.consumer({
    groupId: "judge-worker",
});

const producer = kafka.producer();
await producer.connect();


async function publish(topic: string, key: string, value: string) {

    await producer.send({
        topic,
        messages: [{ key, value }]
    });
}


await consumer.connect();
await consumer.subscribe({
    topic: TOPICS.SUBMISSIONS_PENDING,
    fromBeginning: true
});

await consumer.run({
    autoCommit: false,

    eachMessage:

        async ({ topic, partition, message, heartbeat }) => {

            const raw = message.value?.toString() ?? "";
            const key = message.key?.toString() ?? "";

            const res = parseSubmissionCreatedEvent(message.value);





            //If the event is not valid , put it in dlq and commit next offset 
            if (!res.ok) {
                await publish(TOPICS.SUBMISSIONS_DLQ, key, raw);
                await commitNextOffset(topic, partition, message.offset);
                return;
            }



            const event = res.data;

            // Keep the consumer alive during long judging operations.
            const beat = setInterval(() => heartbeat().catch(() => { }), 3000);


            try {

                let result;
                try {

                    //Lets try to get our event judged but with few retries 
                    result = await judgeWithRetry(event);

                } catch (error) {

                    //Poison Error put it in dlq
                    if (error instanceof PoisonError) {
                        await publish(TOPICS.SUBMISSIONS_DLQ, key, raw);
                        await commitNextOffset(topic, partition, message.offset);
                        return;
                    }


                    // Infra related issues 
                    throw error;

                }


                //Successfully judged put the result in Submissions Judged topic and commit next offset
                await publish(TOPICS.SUBMISSIONS_JUDGED, key, JSON.stringify(result));
                await commitNextOffset(topic, partition, message.offset);


            } finally {
                clearInterval(beat);
            }
        }
});


async function commitNextOffset(topic: string, partition: number, offset: string) {
    await consumer.commitOffsets([
        {
            topic,
            partition,
            offset: (BigInt(offset) + 1n).toString()
        }
    ]);
};




//This is a very fake function for now .......

export async function judgeEvent(event: SubmissionCreatedEvent) {
    return { submissionId: event.submissionId, verdict: "AC" };
};




let stopping = false;

async function shutdown() {
    if (stopping) return;
    stopping = true;
    setTimeout(() => process.exit(1), 60_000).unref();
    await consumer.stop();
    await consumer.disconnect();
    await producer.disconnect();
    process.exit(0);
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);



/* 

User code -> return with verdict

poison -> put in dlq directly

transient per message error -> retry with backoff 

worker / infra outage -> do not commit , do not dlq ,,, let if fail or pause so messages stay in kafka until a healthy
worker process them


*/

