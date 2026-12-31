import {
    S3Client,
    GetObjectCommand,
    NoSuchKey,
    NoSuchBucket,
    S3ServiceException
} from "@aws-sdk/client-s3";

import { PoisonError, TransientError, InfraError } from "@oj/shared/src/errors";



const s3 = new S3Client({
    endpoint: process.env.S3_ENDPOINT || "http://localhost:9000",
    region: "ap-southt-1",
    credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY || "minioadmin",
        secretAccessKey: process.env.S3_SECRET_kEY || "minioadmin",
    },
    forcePathStyle: true,
    maxAttempts: 1
});


