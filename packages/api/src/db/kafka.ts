import { TOPICS, type SubmissionCreatedEvent } from "@oj/shared";
import { Kafka } from "kafkajs";


export const kafka = new Kafka({
    clientId: "oj-kafka-client",
    brokers: process.env.KAFKA_BROKERS?.split(",") || ["localhost:9092"]
});

export const producer = kafka.producer();
export const admin = kafka.admin();



export async function initQueue() {

    await admin.connect();
    try {


        const existingTopics = new Set(await admin.listTopics());


        const topicsToCreate = [...new Set(Object.values(TOPICS))]
            .filter((topic) => !existingTopics.has(topic));

        if (topicsToCreate.length > 0) {



            await admin.createTopics({
                waitForLeaders: true,
                topics: topicsToCreate.map((topic) => ({
                    topic,
                    numPartitions: 1,
                    replicationFactor: 1

                }))
            });

            console.log("All topics created");
        } else {
            console.log("All topics exists");
        }

    } finally {
        await admin.disconnect();
    }

    await producer.connect();

};


export async function publishSubmissionCreated(event: SubmissionCreatedEvent) {


    try {

        const result = await producer.send({
            topic: TOPICS.SUBMISSIONS_PENDING,
            messages: [{
                key: event.submissionId,
                value: JSON.stringify(event)
            }]
        });


        console.log("Event published successfully ", result);


    } catch (error) {
        console.log("Error publishing submission created event ", error);
    }
};

