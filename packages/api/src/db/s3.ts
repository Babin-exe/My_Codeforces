
import { CreateBucketCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const accessKeyId = process.env.S3_ACCESS_KEY_ID || "minioadmin";
const secretAccessKey = process.env.S3_SECRET_KEY || "minioadmin";
const endpoint = process.env.S3_ENDPOINT || "http://localhost:9000";


export const s3 = new S3Client({
    endpoint,
    region: "ap-south-1",
    credentials: {
        accessKeyId,
        secretAccessKey
    },
    forcePathStyle: true,
});


export const BUCKETS = {
    TESTCASES: "oj-testcases",
    SUBMISSIONS: "oj-submissions",
} as const;


export async function initStorage() {

    for (const bucket of Object.values(BUCKETS)) {

        try {
            await s3.send(new HeadBucketCommand({ Bucket: bucket }));
        } catch {
            console.log(`Creating bucket : ${bucket} ...`);
            await s3.send(new CreateBucketCommand({ Bucket: bucket }));
        }
    }
    console.log("All buckets initialized");
};


export async function uploadFile(
    bucket: string,
    key: string,
    body: string | Uint8Array | Buffer,
    contentType: string = "text/plain"
) {

    await s3.send(new PutObjectCommand(
        {
            Bucket: bucket,
            Key: key,
            Body: body,
            ContentType: contentType
        }));

    return key;
};

export async function getFile(bucket: string, key: string): Promise<string> {

    const response = await s3.send(new GetObjectCommand(
        {
            Bucket: bucket,
            Key: key
        }));
    return (await response.Body?.transformToString()) ?? "";
};