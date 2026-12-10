import type { Request, Response, NextFunction } from "express";
import { createProblem, getProblemById, getProblemBySlug, getSubmission, searchProblems, submitProblem } from "../services/problem.services.ts";
import { AppError } from "../utils/app-error.ts";
import type { CreateProblemInput, ProblemIdParamSchema, ProblemSlugParamSchema, SearchProblemsQuerySchema } from "../validators/problem.validators.ts";
import type { submissionIdSchemaType, SubmissionIdType, SubmissionRequestType } from "../validators/submission.validator.ts";




export async function createProblemHandler(req: Request, res: Response, next: NextFunction) {
  try {

    if (!req.user) {
      throw new AppError(401, "Not authenticated");
    }

    if (req.user.role !== "ADMIN") {
      throw new AppError(403, "Unauthorised to create problem");
    }



    const input = req.body as CreateProblemInput;
    const userId = req.user.id;

    const result = await createProblem(input, userId);

    return res.status(201).json({
      success: true,
      message: "Problem created successfully",
      data: result,
    });

  } catch (error) {
    next(error);
  }
};


export async function getProblemBySlugHandler(req: Request, res: Response, next: NextFunction) {

  try {

    if (!req.user) {
      throw new AppError(401, "Not authenticated");
    }

    const { slug } = req.params as ProblemSlugParamSchema;

    const result = await getProblemBySlug(slug);

    return res.status(200).json({
      success: true,
      message: "Successfully retrieved problem",
      data: result
    });
  }
  catch (error) {
    next(error);
  }

};

export async function searchProblemsHandler(req: Request, res: Response, next: NextFunction) {


  try {

    const query = req.query as unknown as SearchProblemsQuerySchema;

    const result = await searchProblems(query);

    return res.status(200).json({
      success: true,
      message: "Problems retrived successfully",
      data: result.problems,
      pagination: result.pagination
    });


  } catch (error) {
    next(error);
  }

};


export async function getProblemByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {


    if (!req.user) {
      throw new AppError(401, "Not Authenticated");
    }

    const { id } = req.params as ProblemIdParamSchema;


    const result = await getProblemById(id);

    return res.status(200).json({ success: true, message: "Successfully retrived problem", data: result })

  } catch (error) {
    next(error);
  }

};

// problem return is giving all the data from db, cut it .

export async function submitProblemHandler(req: Request, res: Response, next: NextFunction) {

  try {

    if (!req.user) { throw new AppError(401, "Not authenticated"); }

    const submissionInfo = req.body as SubmissionRequestType;



    const result = await submitProblem(submissionInfo, req.user.id);

    return res.status(201).json({ success: true, message: "Problem submitted successfully", data: result })

  } catch (error) { next(error); }
};

export async function getSubmissionHandler(req: Request<submissionIdSchemaType>, res: Response, next: NextFunction) {
  try {

    const result = await getSubmission(req.params.id);

    return res.status(200).
      json({
        success: true,
        message: "Submissions retrieved successfully",
        data: result
      });

  } catch (error) {
    next(error);
  }

};