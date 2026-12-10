import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.ts";
import { validateBody, validateParams, validateQuery } from "../middleware/validate.middleware.ts";
import { createProblemSchema, problemIdParamSchema, problemSlugParamSchema, searchProblemsQuerySchema } from "../validators/problem.validators.ts";
import { createProblemHandler, getProblemByIdHandler, getProblemBySlugHandler, getSubmissionHandler, searchProblemsHandler, submitProblemHandler } from "../controllers/problem.controllers.ts";
import { submissionValidationSchema, submissionIdSchema } from "../validators/submission.validator.ts";


export const problemRouter = Router();



problemRouter.post("/create", authenticate, validateBody(createProblemSchema), createProblemHandler);
problemRouter.get("/search", validateQuery(searchProblemsQuerySchema), searchProblemsHandler);
problemRouter.post("/submit", authenticate, validateBody(submissionValidationSchema), submitProblemHandler);
problemRouter.get("/submissions/:id", authenticate, validateParams(submissionIdSchema), getSubmissionHandler);
problemRouter.get("/id/:id", authenticate, validateParams(problemIdParamSchema), getProblemByIdHandler);
problemRouter.get("/:slug", authenticate, validateParams(problemSlugParamSchema), getProblemBySlugHandler);