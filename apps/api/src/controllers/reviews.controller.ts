
import type { Request, Response, NextFunction } from "express";

import { AppError } from "../errors/app-error.js";
import {
  createReview,
  getReviewHistory,
  getReviewQueue,
} from "../services/reviews.service.js";
import { prisma } from "../config/database.js";
import { notFound } from "../errors/app-error.js";
import { getAuth, ok, paginationSchema, uuidParam } from "../utils/http.js";
import { assertWorkOrderAccess } from "../utils/scope.js";
import { createReviewSchema } from "../validators/reviews.validator.js";

export async function createReviewController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // 1. Get authenticated user context.
    const auth = res.locals.auth;

    if (!auth) {
      throw new AppError(
        "Authentication required",
        401,
        "AUTHENTICATION_REQUIRED"
      );
    }

    // 2. Validate work-order ID.
    const workOrderId = req.params.workOrderId;

    if (
      typeof workOrderId !== "string" ||
      !workOrderId.trim()
    ) {
      throw new AppError(
        "Invalid work order ID",
        400,
        "INVALID_WORK_ORDER_ID"
      );
    }

    // 3. Validate request body.
    const validation = createReviewSchema.safeParse(req.body);

    if (!validation.success) {
      throw validation.error;
    }

    // 4. Execute the review operation.
    const result = await createReview({
      workOrderId,
      organizationId: auth.organizationId,
      reviewerId: auth.userId,
      role: auth.role,
      decision: validation.data.decision,
      comments: validation.data.comments,
    });

    // 5. Return successful response.
    res.status(201).json({
      success: true,
      message: "Work order reviewed successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getReviewQueueController(req: Request, res: Response, next: NextFunction) {
  try {
    const { page, limit } = paginationSchema.parse(req.query);
    const result = await getReviewQueue(getAuth(res).organizationId, page, limit);

    res.status(200).json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}

export async function getReviewHistoryController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuth(res);
    const workOrderId = uuidParam(req, "workOrderId");

    await assertWorkOrderAccess(auth, workOrderId);
    ok(res, await getReviewHistory(auth.organizationId, workOrderId));
  } catch (error) {
    next(error);
  }
}

// POST /service-reports/:reportId/review (blueprint route form)
export async function reviewByReportController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuth(res);
    const reportId = uuidParam(req, "reportId");
    const input = createReviewSchema.parse(req.body);

    const report = await prisma.serviceReport.findFirst({
      where: { id: reportId, workOrder: { site: { customer: { organizationId: auth.organizationId } } } },
      select: { workOrderId: true, version: true },
    });

    if (!report) throw notFound("Service report");

    const latest = await prisma.serviceReport.aggregate({
      where: { workOrderId: report.workOrderId },
      _max: { version: true },
    });

    if (latest._max.version !== report.version) {
      throw new AppError("Only the latest report version can be reviewed", 409, "REPORT_SUPERSEDED");
    }

    const result = await createReview({
      workOrderId: report.workOrderId,
      organizationId: auth.organizationId,
      reviewerId: auth.userId,
      role: auth.role,
      ...input,
    });

    ok(res, result, "Work order reviewed successfully", 201);
  } catch (error) {
    next(error);
  }
}
