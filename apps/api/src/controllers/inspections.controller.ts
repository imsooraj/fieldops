import type { Request, Response, NextFunction } from "express";
import { z } from "zod";

import { getAuth, ok, uuidParam } from "../utils/http.js";
import {
  saveInspectionResultsSchema,
  submitInspectionSchema,
} from "../validators/inspections.validator.js";
import { prisma } from "../config/database.js";
import {
  listInspections,
  startInspection,
  getInspectionById,
  saveInspectionResult,
  submitInspection,
} from "../services/inspections.service.js";

import {
  startInspectionSchema,
  saveInspectionResultSchema,
} from "../validators/inspections.validator.js";

import { AppError } from "../errors/app-error.js";

function getSingleRouteParam(
  value: string | string[] | undefined,
  name: string
): string {
  const result = Array.isArray(value) ? value[0] : value;

  if (typeof result !== "string" || !z.string().uuid().safeParse(result).success) {
    throw new AppError(`Invalid ${name}`, 400, "INVALID_ROUTE_PARAM");
  }

  return result;
}

function getTechnicianAuth(res: Response) {
  const auth = res.locals.auth;

  if (!auth?.userId || !auth?.organizationId) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }

  return {
    technicianId: auth.userId as string,
    organizationId: auth.organizationId as string,
  };
}

export async function startInspectionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workOrderId = getSingleRouteParam(
      req.params.workOrderId,
      "workOrderId"
    );

    const auth = getTechnicianAuth(res);
    const validation = startInspectionSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid inspection details",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const inspection = await startInspection({
      workOrderId,
      ...auth,
      input: validation.data,
    });

    res.status(201).json({
      success: true,
      message: "Inspection started successfully",
      data: inspection,
    });
  } catch (error) {
    next(error);
  }
}

export async function getInspectionByIdController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workOrderId = getSingleRouteParam(
      req.params.workOrderId,
      "workOrderId"
    );

    const inspectionId = getSingleRouteParam(
      req.params.inspectionId,
      "inspectionId"
    );

    const auth = getTechnicianAuth(res);

    const inspection = await getInspectionById({
      workOrderId,
      inspectionId,
      ...auth,
    });

    res.status(200).json({
      success: true,
      message: "Inspection fetched successfully",
      data: inspection,
    });
  } catch (error) {
    next(error);
  }
}

export async function saveInspectionResultController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workOrderId = getSingleRouteParam(
      req.params.workOrderId,
      "workOrderId"
    );

    const inspectionId = getSingleRouteParam(
      req.params.inspectionId,
      "inspectionId"
    );

    const itemId = getSingleRouteParam(req.params.itemId, "itemId");

    const auth = getTechnicianAuth(res);
    const validation = saveInspectionResultSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid inspection response",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await saveInspectionResult({
      workOrderId,
      inspectionId,
      itemId,
      ...auth,
      input: validation.data,
    });

    res.status(200).json({
      success: true,
      message: "Inspection response saved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function submitInspectionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workOrderId = getSingleRouteParam(
      req.params.workOrderId,
      "workOrderId"
    );

    const inspectionId = getSingleRouteParam(
      req.params.inspectionId,
      "inspectionId"
    );

    const auth = getTechnicianAuth(res);

    const inspection = await submitInspection({
      escalationNote: submitInspectionSchema.parse(req.body ?? {}).escalationNote,
      workOrderId,
      inspectionId,
      ...auth,
    });

    res.status(200).json({
      success: true,
      message: "Inspection submitted successfully",
      data: inspection,
    });
  } catch (error) {
    next(error);
  }
}
export async function listInspectionsController(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await listInspections(getAuth(res), uuidParam(req, "workOrderId")));
  } catch (error) {
    next(error);
  }
}

// Saves several answers at once; either all are stored or none.
export async function saveInspectionResultsController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const auth = getAuth(res);
    const workOrderId = uuidParam(req, "workOrderId");
    const { inspectionId, results } = saveInspectionResultsSchema.parse(req.body);

    const saved = await prisma.$transaction(async (tx) => {
      const output = [];

      for (const { itemId, ...input } of results) {
        output.push(
          await saveInspectionResult(
            {
              workOrderId,
              inspectionId,
              itemId,
              organizationId: auth.organizationId,
              technicianId: auth.userId,
              input,
            },
            tx
          )
        );
      }

      return output;
    });

    ok(res, saved, "Inspection results saved");
  } catch (error) {
    next(error);
  }
}
