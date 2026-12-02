
import type { Request, Response, NextFunction } from "express";

import {
  assignWorkOrder,
  updateWorkOrderAssignment,
} from "../services/work-order-assignments.service.js";

import {
  assignWorkOrderSchema,
  updateWorkOrderAssignmentSchema,
} from "../validators/work-order-assignments.validator.js";
import { handle } from "../utils/handler.js";
import { getAuth, ok, uuidParam } from "../utils/http.js";
import { removeWorkOrderAssignment } from "../services/work-order-assignments.service.js";

export async function assignWorkOrderController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workOrderId = req.params.workOrderId;

    if (typeof workOrderId !== "string" || !workOrderId.trim()) {
      res.status(400).json({
        success: false,
        message: "Valid work order ID is required",
      });
      return;
    }

    const auth = res.locals.auth;

    if (!auth?.userId || !auth?.organizationId) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const validation = assignWorkOrderSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid assignment details",
        errors: validation.error.flatten(),
      });
      return;
    }

    const result = await assignWorkOrder({
      workOrderId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      ...validation.data,
    });

    res.status(201).json({
      success: true,
      message: "Technician assigned successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateWorkOrderAssignmentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const workOrderId = req.params.workOrderId;
    const assignmentId = req.params.assignmentId;

    if (
      typeof workOrderId !== "string" ||
      !workOrderId.trim() ||
      typeof assignmentId !== "string" ||
      !assignmentId.trim()
    ) {
      res.status(400).json({
        success: false,
        message: "Valid work order and assignment IDs are required",
      });
      return;
    }

    const auth = res.locals.auth;

    if (!auth?.userId || !auth?.organizationId) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const validation = updateWorkOrderAssignmentSchema.safeParse(
      req.body
    );

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid assignment update",
        errors: validation.error.flatten(),
      });
      return;
    }

    const result = await updateWorkOrderAssignment({
      workOrderId,
      assignmentId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      ...validation.data,
    });

    res.status(200).json({
      success: true,
      message: result.reassigned
        ? "Technician reassigned successfully"
        : "Assignment schedule updated successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}


export const removeWorkOrderAssignmentController = handle(async (req, res) => {
  const auth = getAuth(res);
  const result = await removeWorkOrderAssignment({
    workOrderId: uuidParam(req, "workOrderId"),
    assignmentId: uuidParam(req, "assignmentId"),
    organizationId: auth.organizationId,
    actorId: auth.userId,
  });

  ok(res, result, "Technician removed");
});
