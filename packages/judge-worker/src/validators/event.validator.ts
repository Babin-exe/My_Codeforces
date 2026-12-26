import { CheckerType, Languages, type LanguageKeys } from "@oj/shared";
import { z } from "zod";
import { type SubmissionCreatedEvent } from "@oj/shared";


export const baseEvent = z.object({
    eventId: z.string().min(1),
    schemaVersion: z.literal(1),
    traceId: z.string().min(1),
    createdAt: z.iso.datetime()
});

export const EventExecutionConfig = z.object({
    timeLimitMs: z.number().int().positive(),
    memoryLimitMb: z.number().int().positive(),
    outputLimitMb: z.number().int().positive(),
    checkerType: z.enum(CheckerType),
    checkerCustomScriptS3Key: z.string().min(1).optional()
}).refine((data) => {

    if (data.checkerType === CheckerType.STANDARD) {

        return data.checkerCustomScriptS3Key === undefined
    }

    return Boolean(data.checkerCustomScriptS3Key);
},
    {
        //error may happend due to standard + s3Key is present

        message: "checkerCustomScriptS3Key is required for SPECIAL / INTERACTIVE checkers",
        path: ["checkerCustomScriptS3Key"]
    }
);



export const submissionCreatedEvent = baseEvent.extend({
    type: z.literal("SUBMISSION_CREATED"),
    submissionId: z.uuid(),
    userId: z.uuid(),
    problemId: z.uuid(),
    problemVersionId: z.uuid(),
    language: z.enum(Object.keys(Languages) as [LanguageKeys, ...LanguageKeys[]]),
    sourceCodeKey: z.string().min(1),
    executionConfig: EventExecutionConfig
}) satisfies z.ZodType<SubmissionCreatedEvent>;



export function parseSubmissionCreatedEvent(event: Buffer | null) {

    if (event === null || !event.toString("utf-8").trim()) {
        return { ok: false, reason: "Empty message value" } as const;
    }

    const raw = event.toString("utf-8");
    let parsed: unknown;

    try {
        parsed = JSON.parse(raw);
    } catch {
        return { ok: false, reason: "Invalid JSON" } as const;
    }

    const result = submissionCreatedEvent.safeParse(parsed);

    if (!result.success) {
        return { ok: false, reason: "Invalid schema", issues: result.error.issues } as const;
    }

    return { ok: true, data: result.data } as const;


};



