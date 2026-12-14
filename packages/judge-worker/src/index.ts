import { Kafka } from "kafkajs";
import { TOPICS } from "@oj/shared";
import { parseSubmissionCreatedEvent } from "./validators/event.validator";



const kafka = new Kafka({
    clientId: "oj-worker",
    brokers: process.env.KAFKA_BROKERS?.split(",") || ["localhost:9092"]
});


const consumer = kafka.consumer({
    groupId: "judge-worker",
});


await consumer.connect();
await consumer.subscribe({
    topic: TOPICS.SUBMISSIONS_PENDING,
    fromBeginning: true
});

await consumer.run({
    eachMessage: async ({ topic, partition, message }) => {

        const res = parseSubmissionCreatedEvent(message.value);

        if (!res.ok) {

            console.log("Invalid submission event",
                {
                    topic,
                    partition,
                    reason: res.reason,
                    issues: res.issues
                });

            return;
        }

        const event = res.data;
        console.log("Event is here : ", event);

    },
});



