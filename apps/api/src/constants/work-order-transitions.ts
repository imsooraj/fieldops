import { WorkOrderStatus } from "../generated/prisma/client.js";

/*
 * Domain specification for the work-order lifecycle.
 * Blueprint naming: OPEN = CREATED, UNDER_REVIEW = SUBMITTED,
 * REWORK_REQUIRED = REWORK.
 */
export const WORK_ORDER_TRANSITIONS: Record<WorkOrderStatus, readonly WorkOrderStatus[]> = {
  [WorkOrderStatus.DRAFT]: [WorkOrderStatus.CREATED, WorkOrderStatus.CANCELLED],
  [WorkOrderStatus.CREATED]: [WorkOrderStatus.ASSIGNED, WorkOrderStatus.CANCELLED],
  [WorkOrderStatus.ASSIGNED]: [WorkOrderStatus.ACCEPTED, WorkOrderStatus.CANCELLED],
  [WorkOrderStatus.ACCEPTED]: [WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.CANCELLED],
  [WorkOrderStatus.IN_PROGRESS]: [WorkOrderStatus.ON_HOLD, WorkOrderStatus.COMPLETED],
  [WorkOrderStatus.ON_HOLD]: [WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.CANCELLED],
  [WorkOrderStatus.COMPLETED]: [WorkOrderStatus.SUBMITTED, WorkOrderStatus.REOPENED],
  [WorkOrderStatus.SUBMITTED]: [WorkOrderStatus.APPROVED, WorkOrderStatus.REWORK],
  [WorkOrderStatus.APPROVED]: [WorkOrderStatus.CLOSED, WorkOrderStatus.REOPENED],
  [WorkOrderStatus.CLOSED]: [],
  [WorkOrderStatus.REWORK]: [WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.CANCELLED],
  [WorkOrderStatus.CANCELLED]: [],
  [WorkOrderStatus.REOPENED]: [WorkOrderStatus.ASSIGNED, WorkOrderStatus.CANCELLED],
};
