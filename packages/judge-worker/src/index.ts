import { Kafka } from "kafkajs";
import { TOPICS, type SubmissionCreatedEvent } from "@oj/shared";
import { parseSubmissionCreatedEvent } from "./validators/event.validator";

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
            const key = message.value?.toString() ?? "";
            const res = parseSubmissionCreatedEvent(message.value);



            if (!res.ok) {
                await publish(TOPICS.SUBMISSIONS_DLQ, key, raw);
                await commitNextOffset(topic, partition, message.offset);
                return;
            }


            const event = res.data;
            const beat = setInterval(() => heartbeat().catch(() => { }), 3000);


            try {

                let result;
                try {
                    result = judgeEvent(event);
                } catch (error) {
                    await publish(TOPICS.SUBMISSIONS_DLQ, key, raw);
                    await commitNextOffset(topic, partition, message.offset);
                    return;
                }


                await publish(TOPICS.SUBMISSIONS_JUDGED, key, raw);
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




export async function judgeEvent(event: SubmissionCreatedEvent) {
    //some stuff that i have to write here
}

