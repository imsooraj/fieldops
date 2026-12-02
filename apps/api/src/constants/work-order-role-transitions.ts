import { WorkOrderStatus as S } from "../generated/prisma/client.js";
import { ROLES, type Role } from "./roles.js";

// ADMIN may perform every valid transition except the technician's (see work-order-authorization).
export const WORK_ORDER_ROLE_TRANSITIONS: Partial<
  Record<Role, Partial<Record<S, readonly S[]>>>
> = {
  [ROLES.DISPATCHER]: {
    [S.DRAFT]: [S.CREATED, S.CANCELLED],
    [S.CREATED]: [S.ASSIGNED, S.CANCELLED],
    [S.ASSIGNED]: [S.CANCELLED],
    [S.ACCEPTED]: [S.CANCELLED],
    [S.ON_HOLD]: [S.CANCELLED],
    [S.REWORK]: [S.CANCELLED],
    [S.REOPENED]: [S.ASSIGNED, S.CANCELLED],
  },
  [ROLES.TECHNICIAN]: {
    [S.ASSIGNED]: [S.ACCEPTED],
    [S.ACCEPTED]: [S.IN_PROGRESS],
    [S.IN_PROGRESS]: [S.ON_HOLD, S.COMPLETED],
    [S.ON_HOLD]: [S.IN_PROGRESS],
    [S.REWORK]: [S.IN_PROGRESS],
    [S.COMPLETED]: [S.SUBMITTED],
  },
  [ROLES.MANAGER]: {
    [S.CREATED]: [S.CANCELLED],
    [S.ASSIGNED]: [S.CANCELLED],
    [S.ACCEPTED]: [S.CANCELLED],
    [S.ON_HOLD]: [S.CANCELLED],
    [S.REWORK]: [S.CANCELLED],
    [S.REOPENED]: [S.CANCELLED],
    [S.SUBMITTED]: [S.APPROVED, S.REWORK],
    [S.COMPLETED]: [S.REOPENED],
    [S.APPROVED]: [S.CLOSED, S.REOPENED],
  },
};
