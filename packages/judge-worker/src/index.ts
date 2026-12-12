import { Kafka } from "kafkajs";


const kafka = new Kafka({
    clientId: "oj-worker",
    brokers: process.env.KAFKA_BROKERS?.split(",") || ["localhost:9902"]
});


const consumer = kafka.consumer({
    groupId: "judge-worker",
});


await consumer.connect();
await consumer.subscribe({
    topic: "submissions.pending",
    fromBeginning: true
});

await consumer.run({
    eachMessage: async ({ topic, partition, message }) => {
        const event = message.value?.toString();
        console.log("This is some event : ", event);
    },
});



