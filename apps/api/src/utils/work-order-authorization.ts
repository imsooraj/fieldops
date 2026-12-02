
import { WorkOrderStatus } from "../generated/prisma/client.js";
import { ROLES, type Role } from "../constants/roles.js";
import { WORK_ORDER_ROLE_TRANSITIONS } from "../constants/work-order-role-transitions.js";

// Doing the work is the assigned technician's own statement, so nobody else makes it.
const TECHNICIAN_ONLY: readonly WorkOrderStatus[] = [
  WorkOrderStatus.ACCEPTED,
  WorkOrderStatus.IN_PROGRESS,
  WorkOrderStatus.ON_HOLD,
  WorkOrderStatus.COMPLETED,
  WorkOrderStatus.SUBMITTED,
];

export function canRolePerformWorkOrderTransition(
  role: string,
  currentStatus: WorkOrderStatus,
  nextStatus: WorkOrderStatus
): boolean {
  try {
    // ADMIN can perform every globally valid transition except the technician's own.
    if (role === ROLES.ADMIN) {
      return !TECHNICIAN_ONLY.includes(nextStatus);
    }

    // Reject unknown roles.
    if (!Object.values(ROLES).includes(role as Role)) {
      return false;
    }

    const allowedTransitions =
      WORK_ORDER_ROLE_TRANSITIONS[role as Role]?.[currentStatus] ?? [];

    return allowedTransitions.includes(nextStatus);
  } catch (error) {
    console.error("Work-order authorization failed:", error);
    throw new Error("Unable to authorize work-order transition");
  }
}
