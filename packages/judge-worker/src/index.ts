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




