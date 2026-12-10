import z, { uuid } from "zod";
import { getSupportedLanguageIds } from "@oj/shared";

const MAX_SOURCE_CODE_LENGTH = 1024 * 1024;

export const submissionValidationSchema = z.object({

    problemId: z.uuid(),

    sourceCode: z.string().refine(
        (code) => code.trim().length > 0,
        "Source code cannot be empty"
    ).refine((code) => new TextEncoder().encode(code).
        byteLength <= MAX_SOURCE_CODE_LENGTH,
        `Source code cannot exceed ${(MAX_SOURCE_CODE_LENGTH / 1024 / 1024)}MB`),


    language: z.enum(getSupportedLanguageIds()),
});


export type SubmissionRequestType = z.infer<typeof submissionValidationSchema>;



export const submissionId = z.string().uuid();
export type SubmissionIdType = z.infer<typeof submissionId>;


export const submissionIdSchema = z.object({ id: submissionId });
export type submissionIdSchemaType = z.infer<typeof submissionIdSchema>;

