import { db } from "../db/connection.ts";
import { problems, problemVersions, submissions } from "../db/schema.ts";
import { eq, and, or, isNull, gte, lte, ilike, asc, count } from "drizzle-orm";
import { AppError } from "../utils/app-error.ts";
import type { CreateProblemInput, SearchProblemsQuerySchema } from "../validators/problem.validators.ts";
import type { SubmissionIdType, SubmissionRequestType } from "../validators/submission.validator.ts";
import { CheckerType, getLanguage, getSupportedLanguageIds, type SubmissionCreatedEvent } from "@oj/shared";
import { BUCKETS, uploadFile } from "../db/s3.ts";
import { randomUUID, type UUID } from "node:crypto"
import { publishSubmissionCreated } from "../db/kafka.ts";



/*

  Creating a problem requires TWO inserts:
    1. Insert into `problems` table (the problem shell: slug, createdBy)
    2. Insert into `problem_versions` table (the actual content: title, statement, etc.)
  
  What if insert #1 succeeds but insert #2 fails? You'd have an orphaned 
  problem row with no version — broken data.
  
  db.transaction() wraps both inserts in a single database transaction:
    - If everything succeeds → COMMIT (both rows are saved)
    - If anything throws    → ROLLBACK (neither row is saved)
  
  Inside the callback, you use `tx` instead of `db` for all queries.
  `tx` is a "transactional db" — same API, but tied to the transaction.
  
*/

export async function createProblem(input: CreateProblemInput, userId: string) {

  // Check for duplicate slug before attempting insert.
  // Yes, the database has a UNIQUE constraint on slug too, but checking 
  // here lets us return a clean 409 with a human-readable message,
  // instead of catching a raw Postgres unique violation error.

  const existing = await db.query.problems.findFirst({
    where: eq(problems.slug, input.slug),
  });

  if (existing) {
    throw new AppError(409, `Problem with slug '${input.slug}' already exists`);
  }


  // Transaction: both inserts succeed together or neither does
  const result = await db.transaction(async (tx) => {

    // Step 1: Create the problem shell
    const [problem] = await tx.insert(problems).values({
      slug: input.slug,
      createdBy: userId,
    }).returning();

    if (!problem) {
      throw new AppError(500, "Failed to create problem");
    }

    // Step 2: Create the first version (version 1)
    const [version] = await tx.insert(problemVersions).values({
      problemId: problem.id,
      versionNumber: 1,
      createdBy: userId,
      title: input.title,
      statement: input.statement,
      difficulty: input.difficulty,
      timeLimitMs: input.timeLimitMs,
      memoryLimitMb: input.memoryLimitMb,
      outputLimitMb: input.outputLimitMb,
      checkerType: input.checkerType,
      testCaseCount: input.testCaseCount,
      testCaseS3Key: input.testCaseS3Key,
      testCaseVersion: input.testCaseVersion,
      checkerScriptS3Key: input.checkerScriptS3Key ?? null,
    }).returning();

    if (!version) {
      throw new AppError(500, "Failed to create problem version");
    }

    // Return both — the controller decides what to send to the client
    return { problem, version };
  });

  return result;
};

/*
Always remember the shape of data you want to send
*/

export async function getProblemBySlug(slug: string) {

  const problem = await db.query.problems.findFirst({
    where:
      and(
        eq(problems.slug, slug),
        eq(problems.visibility, true),
        eq(problems.status, "PUBLISHED"),
        isNull(problems.deletedAt)
      ),
    with: {
      versions: {
        where: eq(problemVersions.isActive, true),
        limit: 1,
        columns: {
          id: true,
          versionNumber: true,
          title: true,
          statement: true,
          timeLimitMs: true,
          memoryLimitMb: true,
          outputLimitMb: true,
          difficulty: true,
          checkerType: true,
          testCaseCount: true,
          createdAt: true,
        }
      },
    }
  });

  if (!problem) {
    throw new AppError(404, `Problem with slug '${slug}' not found`);
  }

  return problem;
};

export async function getProblemById(id: string) {


  const problem = await db.query.problems.findFirst({
    where:
      and(
        eq(problems.id, id),
        eq(problems.status, "PUBLISHED"),
        eq(problems.visibility, true),
        isNull(problems.deletedAt)
      ),
    with: {
      versions: {
        where: eq(problemVersions.isActive, true),
        limit: 1,
        columns: {
          id: true,
          versionNumber: true,
          title: true,
          statement: true,
          timeLimitMs: true,
          memoryLimitMb: true,
          outputLimitMb: true,
          difficulty: true,
          checkerType: true,
          testCaseCount: true,
          createdAt: true,

        }
      }
    }
  });

  if (!problem) {
    throw new AppError(404, `Problem with id ${id} not found`);
  }

  return problem;
};


export async function searchProblems(query: SearchProblemsQuerySchema) {

  const searchText = query.query?.trim();

  const textFilter = searchText
    ? or(
      ilike(problemVersions.title, `%${searchText}%`),
      ilike(
        problems.slug,
        `%${searchText.replace(/\s+/g, "-")}%`,
      ),
    )
    : undefined;

  const conditions =
    [
      eq(problems.visibility, true),
      eq(problems.status, "PUBLISHED"),
      isNull(problems.deletedAt),
      eq(problemVersions.isActive, true),
      gte(problemVersions.difficulty, query.minRating),
      lte(problemVersions.difficulty, query.maxRating),
      textFilter
    ];


  const whereClause = and(...conditions);


  const [countResult] = await db.select({
    totalItems: count(problems.id),
  })
    .from(problems).
    innerJoin(problemVersions, eq(problemVersions.problemId, problems.id))
    .where(whereClause);


  const totalItems = countResult?.totalItems ?? 0;
  const offset = (query.pageNumber - 1) * query.pageSize;

  const pageProblems = await db
    .select({
      id: problems.id,
      slug: problems.slug,
      title: problemVersions.title,
      difficulty: problemVersions.difficulty,
    })
    .from(problems)
    .innerJoin(
      problemVersions,
      eq(problems.id, problemVersions.problemId),
    )
    .where(whereClause)
    .orderBy(
      asc(problemVersions.title),
      asc(problems.id),
    )
    .limit(query.pageSize)
    .offset(offset);


  const totalPages = Math.ceil(totalItems / query.pageSize);

  return {
    problems: pageProblems,
    pagination: {
      totalItems,
      totalPages,
      currentPage: query.pageNumber,
      pageSize: query.pageSize
    }
  };
};



export async function submitProblem(data: SubmissionRequestType, userId: string) {


  const existingProblem = await db.query.problems.findFirst({
    where: and(
      eq(problems.id, data.problemId),
      eq(problems.visibility, true),
      eq(problems.status, "PUBLISHED"),
      isNull(problems.deletedAt)
    )
  });



  if (!existingProblem) {
    throw new AppError(404, "Problem not found");
  }



  const existingProblemVersion = await db.query.problemVersions.findFirst({
    where: and(
      eq(problemVersions.problemId, existingProblem.id),
      eq(problemVersions.isActive, true)
    )
  });




  if (!existingProblemVersion) {
    throw new AppError(404, "Problem version not found");
  }

  const supportedLanguages = getSupportedLanguageIds();
  const selectedLanguage = supportedLanguages.find(l => l === data.language);
  if (!selectedLanguage) {
    throw new AppError(400, "Unsupported language");
  }



  const language = getLanguage(data.language);

  if (!language) {
    throw new AppError(400, "Unsupported language");
  }



  const submissionId = randomUUID();
  const submissionKey = `${submissionId}/source${language.extension}`;

  const uploadedSubmissionKey = await uploadFile(
    BUCKETS.SUBMISSIONS,
    submissionKey,
    data.sourceCode,
    "text/plain; charset=utf-8"
  );


  if (!uploadedSubmissionKey) {
    throw new AppError(400, "Failed to upload the source code");
  }



  const [insertedSubmission] = await db.insert(submissions).values({
    id: submissionId,
    userId: userId,
    problemId: existingProblem.id,
    problemVersionId: existingProblemVersion.id,
    language: data.language,
    sourceCodeKey: uploadedSubmissionKey,
    verdict: "PENDING",
  }).returning();

  if (!insertedSubmission) {
    throw new AppError(400, "Submission Failed");
  }




  // so now i have to finally create an event and publish it to the topic

  const submissionEvent: SubmissionCreatedEvent = {

    eventId: randomUUID(),
    schemaVersion: 1,
    traceId: randomUUID(),
    createdAt: new Date().toISOString(),
    type: "SUBMISSION_CREATED",
    submissionId: insertedSubmission.id,
    userId,
    problemId: existingProblem.id,
    problemVersionId: existingProblemVersion.id,
    language: data.language,
    sourceCodeKey: uploadedSubmissionKey,
    executionConfig: {
      timeLimitMs: existingProblemVersion.timeLimitMs,
      memoryLimitMb: existingProblemVersion.memoryLimitMb,
      outputLimitMb: existingProblemVersion.outputLimitMb,
      checkerType: existingProblemVersion.checkerType as CheckerType,
      checkerCustomScriptS3Key: existingProblemVersion.checkerScriptS3Key ?? undefined

    }
  };

  try {

    const result = await publishSubmissionCreated(submissionEvent);

    

    console.log("result of the publish Submission created event ", result);

    return insertedSubmission;

  } catch (error) {

    console.log("error in the publish submission created event ", error);


    await db.update(submissions).set({
      verdict: 'INTERNAL_ERROR'
    }).where(and(
      eq(submissions.id, insertedSubmission.id),
      eq(submissions.verdict, "PENDING")));

    throw new AppError(500, "Failed to queue submission");

  }
};


export async function getSubmission(submissionId: SubmissionIdType) {

  const userSubmission = await db.query.submissions.findFirst({
    where: eq(submissions.id, submissionId),

    columns: {
      id: true,
      userId: true,
      problemId: true,
      language: true,
      verdict: true,
      timeMs: true,
      memoryMb: true,
      compilerOutput: true,
      runtimeOutput: true,
      testCaseTotal: true,
      testCasePassed: true,
      createdAt: true
    }

  });

  if (!userSubmission) {
    throw new AppError(404, "Submission not found");
  }
  
  return userSubmission;
};