import type { Request, Response, NextFunction } from "express";

import { WorkOrderStatus } from "../generated/prisma/client.js";
import { notFound } from "../errors/app-error.js";
import {
  closeWorkOrder,
  createWorkOrder,
  getWorkOrderById,
  getWorkOrders,
  updateWorkOrder,
  updateWorkOrderStatus,
} from "../services/work-orders.service.js";
import {
  createWorkOrderSchema,
  getWorkOrdersQuerySchema,
  updateWorkOrderSchema,
  updateWorkOrderStatusSchema,
  workOrderActionSchema,
} from "../validators/work-orders.validator.js";
import { getAuth, ok, uuidParam } from "../utils/http.js";
import { assertWorkOrderAccess } from "../utils/scope.js";
import { respondIdempotent } from "../utils/idempotent-response.js";

export async function getWorkOrdersController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = getWorkOrdersQuerySchema.parse(req.query);
    const result = await getWorkOrders(getAuth(res), query);

    res.status(200).json({ success: true, message: "Work orders fetched successfully", ...result });
  } catch (error) {
    next(error);
  }
}

export async function getWorkOrderByIdController(req: Request, res: Response, next: NextFunction) {
  try {
    const workOrder = await getWorkOrderById(getAuth(res), uuidParam(req, "workOrderId"));

    if (!workOrder) throw notFound("Work order");

    ok(res, workOrder, "Work order fetched successfully");
  } catch (error) {
    next(error);
  }
}

export async function createWorkOrderController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuth(res);
    const input = createWorkOrderSchema.parse(req.body);

    await respondIdempotent(req, res, {
      payload: input,
      status: 201,
      message: "Work order created successfully",
      operation: (tx) =>
        createWorkOrder(
          { input, organizationId: auth.organizationId, actorId: auth.userId },
          tx
        ),
    });
  } catch (error) {
    next(error);
  }
}

export async function updateWorkOrderController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = updateWorkOrderSchema.parse(req.body);
    const workOrder = await updateWorkOrder(getAuth(res), uuidParam(req, "workOrderId"), input);

    ok(res, workOrder, "Work order updated successfully");
  } catch (error) {
    next(error);
  }
}

// PATCH /work-orders/:workOrderId/status
export async function updateWorkOrderStatusController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { nextStatus, reason } = updateWorkOrderStatusSchema.parse(req.body);
    await transition(req, res, nextStatus, reason);
  } catch (error) {
    next(error);
  }
}

// POST /work-orders/:workOrderId/{accept,start,pause,resume,complete,cancel,reopen,publish}
export const workOrderActionController =
  (nextStatus: WorkOrderStatus) => async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { reason } = workOrderActionSchema.parse(req.body ?? {});
      await transition(req, res, nextStatus, reason);
    } catch (error) {
      next(error);
    }
  };

async function transition(
  req: Request,
  res: Response,
  nextStatus: WorkOrderStatus,
  reason?: string
) {
  const auth = getAuth(res);
  const workOrderId = uuidParam(req, "workOrderId");

  await respondIdempotent(req, res, {
    payload: { workOrderId, nextStatus, reason: reason ?? null },
    message: "Work-order status updated successfully",
    operation: (tx) =>
      updateWorkOrderStatus(
        {
          workOrderId,
          organizationId: auth.organizationId,
          actorId: auth.userId,
          role: auth.role,
          nextStatus,
          reason,
        },
        tx
      ),
  });
}

export async function closeWorkOrderController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuth(res);
    const workOrderId = uuidParam(req, "workOrderId");

    await assertWorkOrderAccess(auth, workOrderId);

    const result = await closeWorkOrder({
      workOrderId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      role: auth.role,
    });

    ok(res, result, "Work order closed successfully");
  } catch (error) {
    next(error);
  }
}
