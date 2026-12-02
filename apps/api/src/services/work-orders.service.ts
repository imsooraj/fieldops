import { prisma } from "../config/database.js";
import {
  AssignmentStatus,
  Prisma,
  WorkOrderPriority,
  WorkOrderStatus,
} from "../generated/prisma/client.js";
import { OFFICE_ROLES, ROLES } from "../constants/roles.js";
import { AppError, notFound } from "../errors/app-error.js";
import type { AuthContext } from "../types/auth.types.js";
import type {
  CreateWorkOrderInput,
  GetWorkOrdersQuery,
  UpdateWorkOrderInput,
} from "../validators/work-orders.validator.js";
import { paginationMeta } from "../utils/http.js";
import { assertWorkOrderAccess, workOrderScope } from "../utils/scope.js";
import { inTransaction } from "../utils/transaction.js";
import { canRolePerformWorkOrderTransition } from "../utils/work-order-authorization.js";
import { canTransitionWorkOrderStatus } from "../utils/work-order-workflow.js";
import { createAuditLog } from "./audit-logs.service.js";
import { broadcastWorkOrderChange, findUserIdsByRole, notifyUsers } from "./notify.service.js";

// Work that is still expected to happen (used for overdue and SLA checks).
export const OPEN_STATUSES: WorkOrderStatus[] = [
  WorkOrderStatus.CREATED,
  WorkOrderStatus.ASSIGNED,
  WorkOrderStatus.ACCEPTED,
  WorkOrderStatus.IN_PROGRESS,
  WorkOrderStatus.ON_HOLD,
  WorkOrderStatus.REWORK,
  WorkOrderStatus.REOPENED,
];

// These statuses carry side effects, so only their own endpoints may set them.
const DEDICATED_WORKFLOWS: Partial<Record<WorkOrderStatus, string>> = {
  ASSIGNED: "Use the assignment endpoint to assign a technician",
  SUBMITTED: "Submit a service report to send this job for review",
  APPROVED: "Use the review endpoint to approve a report",
  REWORK: "Use the review endpoint to request rework",
  CLOSED: "Use the close endpoint to close a work order",
};

const technicianSelect = { select: { id: true, name: true, email: true } };

const listInclude = {
  site: { include: { customer: true } },
  asset: true,
  assignments: { include: { technician: technicianSelect }, orderBy: { assignedAt: "asc" } },
} satisfies Prisma.WorkOrderInclude;

function listFilters(query: GetWorkOrdersQuery): Prisma.WorkOrderWhereInput[] {
  const contains = (value: string) => ({ contains: value, mode: "insensitive" as const });
  const filters: Prisma.WorkOrderWhereInput[] = [];

  if (query.search) {
    filters.push({
      OR: [
        { title: contains(query.search) },
        { description: contains(query.search) },
        { site: { name: contains(query.search) } },
        { site: { customer: { name: contains(query.search) } } },
        { asset: { name: contains(query.search) } },
        { asset: { serialNumber: contains(query.search) } },
      ],
    });
  }

  if (query.status) filters.push({ status: query.status });
  if (query.priority) filters.push({ priority: query.priority });
  if (query.siteId) filters.push({ siteId: query.siteId });
  if (query.assetId) filters.push({ assetId: query.assetId });
  if (query.customerId) filters.push({ site: { customerId: query.customerId } });
  if (query.technicianId) {
    filters.push({
      assignments: { some: { technicianId: query.technicianId, unassignedAt: null } },
    });
  }
  if (query.overdue) {
    filters.push({ status: { in: OPEN_STATUSES }, scheduledEnd: { lt: new Date() } });
  }
  if (query.scheduledFrom) filters.push({ scheduledStart: { gte: query.scheduledFrom } });
  if (query.scheduledTo) filters.push({ scheduledStart: { lte: query.scheduledTo } });

  return filters;
}

export async function getWorkOrders(auth: AuthContext, query: GetWorkOrdersQuery) {
  const { page, limit, sortBy, sortOrder } = query;
  const where: Prisma.WorkOrderWhereInput = {
    AND: [workOrderScope(auth), ...listFilters(query)],
  };

  const [data, totalRecords] = await prisma.$transaction([
    prisma.workOrder.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: [{ [sortBy]: sortOrder }, { id: "asc" }],
      include: listInclude,
    }),
    prisma.workOrder.count({ where }),
  ]);

  return {
    // Portal users do not receive technician identities.
    data:
      auth.role === ROLES.CUSTOMER ? data.map((item) => ({ ...item, assignments: [] })) : data,
    pagination: paginationMeta(totalRecords, page, limit),
  };
}

// The server tells the UI which actions are allowed; the UI never decides.
function availableActions(
  auth: AuthContext,
  workOrder: { status: WorkOrderStatus; assignments: { technicianId: string; unassignedAt: Date | null }[] }
): string[] {
  const { status } = workOrder;
  const assignedToMe = workOrder.assignments.some(
    (a) => a.technicianId === auth.userId && !a.unassignedAt
  );
  const mayActOnJob = auth.role !== ROLES.TECHNICIAN || assignedToMe;
  const can = (next: WorkOrderStatus) =>
    mayActOnJob &&
    canTransitionWorkOrderStatus(status, next) &&
    canRolePerformWorkOrderTransition(auth.role, status, next);
  const isOffice = OFFICE_ROLES.includes(auth.role as (typeof OFFICE_ROLES)[number]);
  const isDispatch = auth.role === ROLES.ADMIN || auth.role === ROLES.DISPATCHER;
  const isReviewer = auth.role === ROLES.ADMIN || auth.role === ROLES.MANAGER;
  const isTechnician = auth.role === ROLES.TECHNICIAN && assignedToMe;
  const resuming = status === "ON_HOLD";

  const actions: Record<string, boolean> = {
    publish: status === "DRAFT" && can("CREATED"),
    assign: isDispatch && (status === "CREATED" || status === "REOPENED"),
    // Open to dispatch only until the technician accepts.
    reassign: isDispatch && status === "ASSIGNED",
    unassign: isDispatch && status === "ASSIGNED",
    accept: can("ACCEPTED"),
    start: !resuming && can("IN_PROGRESS"),
    resume: resuming && can("IN_PROGRESS"),
    pause: can("ON_HOLD"),
    complete: can("COMPLETED"),
    cancel: can("CANCELLED"),
    reopen: can("REOPENED"),
    close: isReviewer && status === "APPROVED",
    review: isReviewer && status === "SUBMITTED",
    inspect: isTechnician && status === "IN_PROGRESS",
    recordMaterials: status === "IN_PROGRESS" && mayActOnJob && auth.role !== ROLES.CUSTOMER,
    submitReport: isTechnician && status === "COMPLETED",
    upload: auth.role !== ROLES.CUSTOMER && mayActOnJob && !["CLOSED", "CANCELLED"].includes(status),
    edit: isOffice && isDispatch && !["APPROVED", "CLOSED", "CANCELLED"].includes(status),
  };

  return Object.keys(actions).filter((key) => actions[key]);
}

export async function getWorkOrderById(auth: AuthContext, workOrderId: string) {
  const workOrder = await prisma.workOrder.findFirst({
    where: { AND: [{ id: workOrderId }, workOrderScope(auth)] },
    include: {
      ...listInclude,
      site: { include: { customer: { include: { contacts: true } } } },
      slaPolicy: true,
      requestedBy: { select: { id: true, name: true } },
    },
  });

  if (!workOrder) {
    return null;
  }

  // Portal users see progress, not internal staffing detail.
  if (auth.role === ROLES.CUSTOMER) {
    return { ...workOrder, assignments: [], availableActions: [] as string[] };
  }

  return { ...workOrder, availableActions: availableActions(auth, workOrder) };
}

async function computeSla(
  tx: Prisma.TransactionClient,
  organizationId: string,
  priority: WorkOrderPriority,
  startAt: Date
) {
  const policy = await tx.sLAPolicy.findFirst({
    where: { organizationId, priority, isActive: true },
  });
  const after = (minutes: number) => new Date(startAt.getTime() + minutes * 60_000);

  return {
    slaPolicyId: policy?.id ?? null,
    responseDueAt: policy ? after(policy.responseTargetMinutes) : null,
    resolutionDueAt: policy ? after(policy.resolutionTargetMinutes) : null,
  };
}

async function assertAssetBelongsToSite(
  tx: Prisma.TransactionClient,
  assetId: string,
  siteId: string
) {
  const asset = await tx.asset.findFirst({ where: { id: assetId, siteId }, select: { id: true } });

  if (!asset) {
    throw new AppError("Asset does not belong to the selected site", 400, "INVALID_ASSET_FOR_SITE");
  }
}

export async function createWorkOrder(
  input: {
    input: Omit<CreateWorkOrderInput, "asDraft"> & { asDraft?: boolean };
    organizationId: string;
    actorId: string | null;
    requestedById?: string;
    maintenance?: { planId: string; plannedFor: Date };
  },
  outerTx?: Prisma.TransactionClient
) {
  const { input: data, organizationId, actorId } = input;

  return inTransaction(outerTx, async (tx) => {
    const site = await tx.site.findFirst({
      where: { id: data.siteId, customer: { organizationId } },
      select: { id: true },
    });

    if (!site) {
      throw new AppError("Site not found in this organization", 404, "SITE_NOT_FOUND");
    }

    if (data.assetId) {
      await assertAssetBelongsToSite(tx, data.assetId, site.id);
    }

    const workOrder = await tx.workOrder.create({
      data: {
        siteId: site.id,
        assetId: data.assetId ?? null,
        title: data.title,
        description: data.description ?? null,
        priority: data.priority,
        status: data.asDraft ? WorkOrderStatus.DRAFT : WorkOrderStatus.CREATED,
        scheduledStart: data.scheduledStart ?? null,
        scheduledEnd: data.scheduledEnd ?? null,
        requiredSkills: data.requiredSkills ?? [],
        requestedById: input.requestedById ?? null,
        maintenancePlanId: input.maintenance?.planId ?? null,
        plannedFor: input.maintenance?.plannedFor ?? null,
        ...(await computeSla(tx, organizationId, data.priority, new Date())),
      },
      include: { site: { include: { customer: true } }, asset: true },
    });

    await createAuditLog(tx, {
      organizationId,
      actorId,
      workOrderId: workOrder.id,
      action: "WORK_ORDER_CREATED",
      entityType: "WORK_ORDER",
      entityId: workOrder.id,
      metadata: {
        title: workOrder.title,
        priority: workOrder.priority,
        status: workOrder.status,
        siteId: workOrder.siteId,
        assetId: workOrder.assetId,
      },
    });

    await broadcastWorkOrderChange(tx, organizationId, workOrder.id);

    return workOrder;
  });
}

export async function updateWorkOrder(
  auth: AuthContext,
  workOrderId: string,
  input: UpdateWorkOrderInput
) {
  const { version, ...changes } = input;

  await prisma.$transaction(async (tx) => {
    await assertWorkOrderAccess(auth, workOrderId, tx);
    const current = await tx.workOrder.findUniqueOrThrow({ where: { id: workOrderId } });

    if (["APPROVED", "CLOSED", "CANCELLED"].includes(current.status)) {
      throw new AppError("This work order can no longer be edited", 409, "WORK_ORDER_NOT_EDITABLE");
    }

    const start = changes.scheduledStart === undefined ? current.scheduledStart : changes.scheduledStart;
    const end = changes.scheduledEnd === undefined ? current.scheduledEnd : changes.scheduledEnd;

    if (start && end && end <= start) {
      throw new AppError("Scheduled end must be after scheduled start", 400, "INVALID_SCHEDULE_RANGE");
    }

    if (changes.assetId) {
      await assertAssetBelongsToSite(tx, changes.assetId, current.siteId);
    }

    const sla =
      changes.priority && changes.priority !== current.priority
        ? await computeSla(tx, auth.organizationId, changes.priority, current.createdAt)
        : {};

    const result = await tx.workOrder.updateMany({
      where: { id: workOrderId, version },
      data: { ...changes, ...sla, version: { increment: 1 }, overdueNotifiedAt: null },
    });

    if (result.count !== 1) {
      throw new AppError(
        "This work order was changed by someone else. Reload and apply your edit again.",
        409,
        "WORK_ORDER_VERSION_CONFLICT"
      );
    }

    await createAuditLog(tx, {
      organizationId: auth.organizationId,
      actorId: auth.userId,
      workOrderId,
      action: "WORK_ORDER_UPDATED",
      entityType: "WORK_ORDER",
      entityId: workOrderId,
      metadata: { changedFields: Object.keys(changes) },
    });

    await broadcastWorkOrderChange(tx, auth.organizationId, workOrderId);
  });

  return getWorkOrderById(auth, workOrderId);
}

interface UpdateWorkOrderStatusInput {
  workOrderId: string;
  organizationId: string;
  actorId: string;
  role: string;
  nextStatus: WorkOrderStatus;
  reason?: string;
}

const ASSIGNMENT_STATUS_FOR: Partial<Record<WorkOrderStatus, AssignmentStatus>> = {
  ACCEPTED: AssignmentStatus.ACCEPTED,
  IN_PROGRESS: AssignmentStatus.IN_PROGRESS,
  // AssignmentStatus has no ON_HOLD value.
  ON_HOLD: AssignmentStatus.IN_PROGRESS,
  COMPLETED: AssignmentStatus.COMPLETED,
};

// Update status with workflow validation, role authorization and transaction safety.
export async function updateWorkOrderStatus(
  input: UpdateWorkOrderStatusInput,
  outerTx?: Prisma.TransactionClient
) {
  const { organizationId, actorId, role, nextStatus, reason } = input;
  const dedicated = DEDICATED_WORKFLOWS[nextStatus];

  if (dedicated) {
    throw new AppError(dedicated, 409, "DEDICATED_WORKFLOW_REQUIRED");
  }

  return inTransaction(outerTx, async (tx) => {
    const workOrder = await tx.workOrder.findFirst({
      where: { id: input.workOrderId, site: { customer: { organizationId } } },
      select: { id: true, title: true, status: true, firstRespondedAt: true },
    });

    if (!workOrder) {
      throw notFound("Work order");
    }

    if (!canTransitionWorkOrderStatus(workOrder.status, nextStatus)) {
      throw new AppError(
        "This work-order status transition is not allowed",
        409,
        "INVALID_WORK_ORDER_TRANSITION"
      );
    }

    if (!canRolePerformWorkOrderTransition(role, workOrder.status, nextStatus)) {
      throw new AppError(
        "You are not authorized to perform this transition",
        403,
        "WORK_ORDER_TRANSITION_FORBIDDEN"
      );
    }

    const activeAssignment = await tx.assignment.findFirst({
      where: {
        workOrderId: workOrder.id,
        unassignedAt: null,
        status: { notIn: [AssignmentStatus.REJECTED, AssignmentStatus.UNASSIGNED] },
        ...(role === ROLES.TECHNICIAN && { technicianId: actorId }),
      },
      orderBy: { assignedAt: "desc" },
    });

    if (role === ROLES.TECHNICIAN && !activeAssignment) {
      throw new AppError(
        "You are not actively assigned to this work order",
        403,
        "WORK_ORDER_ASSIGNMENT_REQUIRED"
      );
    }

    const now = new Date();
    const timestamps: Prisma.WorkOrderUpdateManyMutationInput = {
      ...(nextStatus === "ACCEPTED" && !workOrder.firstRespondedAt && { firstRespondedAt: now }),
      ...(nextStatus === "COMPLETED" && { completedAt: now, resolvedAt: now }),
      ...(nextStatus === "REOPENED" && {
        completedAt: null,
        resolvedAt: null,
        closedAt: null,
        overdueNotifiedAt: null,
      }),
      holdReason: nextStatus === "ON_HOLD" ? (reason ?? null) : null,
      ...(nextStatus === "CANCELLED" && { cancelReason: reason ?? null }),
    };

    // Compare-and-set so concurrent requests cannot both win.
    const updated = await tx.workOrder.updateMany({
      where: { id: workOrder.id, status: workOrder.status },
      data: { status: nextStatus, version: { increment: 1 }, ...timestamps },
    });

    if (updated.count === 0) {
      throw new AppError(
        "Work order was updated by another request. Please refresh and try again.",
        409,
        "WORK_ORDER_STATUS_CONFLICT"
      );
    }

    // Cancelling or reopening releases the technician.
    if (nextStatus === "CANCELLED" || nextStatus === "REOPENED") {
      await tx.assignment.updateMany({
        where: { workOrderId: workOrder.id, unassignedAt: null },
        data: { unassignedAt: now, status: AssignmentStatus.UNASSIGNED },
      });
    } else if (activeAssignment && ASSIGNMENT_STATUS_FOR[nextStatus]) {
      await tx.assignment.update({
        where: { id: activeAssignment.id },
        data: { status: ASSIGNMENT_STATUS_FOR[nextStatus] },
      });
    }

    await createAuditLog(tx, {
      organizationId,
      actorId,
      workOrderId: workOrder.id,
      action: "WORK_ORDER_STATUS_CHANGED",
      entityType: "WORK_ORDER",
      entityId: workOrder.id,
      metadata: {
        previousStatus: workOrder.status,
        newStatus: nextStatus,
        reason: reason ?? null,
        assignmentId: activeAssignment?.id ?? null,
      },
    });

    const recipients = await findUserIdsByRole(tx, organizationId, [ROLES.DISPATCHER]);
    if (activeAssignment) recipients.push(activeAssignment.technicianId);

    await notifyUsers(tx, {
      userIds: recipients,
      excludeUserId: actorId,
      type: "WORK_ORDER_STATUS_CHANGED",
      message: `${workOrder.title} is now ${nextStatus.replaceAll("_", " ").toLowerCase()}`,
      data: { workOrderId: workOrder.id, status: nextStatus },
    });

    await broadcastWorkOrderChange(tx, organizationId, workOrder.id);

    return tx.workOrder.findUnique({
      where: { id: workOrder.id },
      include: { site: true, asset: true, assignments: true },
    });
  });
}

export async function closeWorkOrder(input: {
  workOrderId: string;
  organizationId: string;
  actorId: string;
  role: string;
}) {
  return prisma.$transaction(async (tx) => {
    const workOrder = await tx.workOrder.findFirst({
      where: {
        id: input.workOrderId,
        site: { customer: { organizationId: input.organizationId } },
      },
      select: { id: true, status: true },
    });

    if (!workOrder) {
      throw notFound("Work order");
    }

    if (workOrder.status !== WorkOrderStatus.APPROVED) {
      throw new AppError("Only approved work orders can be closed", 409, "WORK_ORDER_NOT_APPROVED");
    }

    if (!canRolePerformWorkOrderTransition(input.role, workOrder.status, WorkOrderStatus.CLOSED)) {
      throw new AppError(
        "You are not authorized to close this work order",
        403,
        "WORK_ORDER_CLOSE_FORBIDDEN"
      );
    }

    const updated = await tx.workOrder.updateMany({
      where: { id: workOrder.id, status: WorkOrderStatus.APPROVED },
      data: { status: WorkOrderStatus.CLOSED, closedAt: new Date(), version: { increment: 1 } },
    });

    if (updated.count === 0) {
      throw new AppError(
        "Work order was updated by another request. Please refresh and try again.",
        409,
        "WORK_ORDER_STATUS_CONFLICT"
      );
    }

    await createAuditLog(tx, {
      organizationId: input.organizationId,
      actorId: input.actorId,
      workOrderId: workOrder.id,
      action: "WORK_ORDER_CLOSED",
      entityType: "WORK_ORDER",
      entityId: workOrder.id,
      metadata: { previousStatus: WorkOrderStatus.APPROVED, newStatus: WorkOrderStatus.CLOSED },
    });

    await broadcastWorkOrderChange(tx, input.organizationId, workOrder.id);

    return tx.workOrder.findUnique({
      where: { id: workOrder.id },
      include: { site: { include: { customer: true } }, asset: true, assignments: true },
    });
  });
}
