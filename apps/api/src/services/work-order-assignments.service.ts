
import { prisma } from "../config/database.js";
import {
  WorkOrderStatus,
  Prisma,
} from "../generated/prisma/client.js";
import { AppError } from "../errors/app-error.js";
import { createAuditLog } from "./audit-logs.service.js";
import { createOutboxEvent } from "./outbox.service.js";
import { broadcastWorkOrderChange } from "./notify.service.js";
import { technicianFitWarnings } from "../utils/technician-fit.js";

import type {
  AssignWorkOrderInput,
  UpdateWorkOrderAssignmentInput,
} from "../validators/work-order-assignments.validator.js";

interface AssignWorkOrderServiceInput extends AssignWorkOrderInput {
  workOrderId: string;
  organizationId: string;
  actorId: string;
}

// No job link: the removed technician can no longer open it.
async function notifyRemoved(tx: Prisma.TransactionClient, userId: string, title: string) {
  await createOutboxEvent(tx, {
    eventType: "WORK_ORDER_UNASSIGNED",
    payload: {
      userId,
      notificationType: "WORK_ORDER_UNASSIGNED",
      notificationPayload: { message: `You are no longer assigned to: ${title}` },
    },
  });
}

// Takes back an assignment that has not been accepted; the job returns to CREATED.
export async function removeWorkOrderAssignment(input: {
  workOrderId: string;
  assignmentId: string;
  organizationId: string;
  actorId: string;
}) {
  const { workOrderId, assignmentId, organizationId, actorId } = input;

  return prisma.$transaction(async (tx) => {
    const workOrder = await tx.workOrder.findFirst({
      where: { id: workOrderId, site: { customer: { organizationId } } },
      select: { id: true, title: true, status: true },
    });

    if (!workOrder) {
      throw new AppError("Work order not found", 404, "WORK_ORDER_NOT_FOUND");
    }

    const assignment = await tx.assignment.findFirst({
      where: { id: assignmentId, workOrderId, unassignedAt: null },
      include: { technician: { select: { name: true } } },
    });

    if (!assignment) {
      throw new AppError("Active assignment not found", 404, "ASSIGNMENT_NOT_FOUND");
    }

    // Compare-and-set, so this cannot undo an acceptance made at the same moment.
    const updated = await tx.workOrder.updateMany({
      where: { id: workOrderId, status: WorkOrderStatus.ASSIGNED },
      data: { status: WorkOrderStatus.CREATED, version: { increment: 1 } },
    });

    if (updated.count !== 1) {
      throw new AppError(
        "A technician can only be removed before accepting the job",
        409,
        "WORK_ORDER_NOT_EDITABLE"
      );
    }

    await tx.assignment.update({
      where: { id: assignmentId },
      data: { unassignedAt: new Date(), status: "UNASSIGNED" },
    });
    await createAuditLog(tx, {
      organizationId,
      actorId,
      workOrderId,
      action: "WORK_ORDER_UNASSIGNED",
      entityType: "ASSIGNMENT",
      entityId: assignmentId,
      metadata: {
        technicianId: assignment.technicianId,
        technicianName: assignment.technician.name,
        previousStatus: WorkOrderStatus.ASSIGNED,
        newStatus: WorkOrderStatus.CREATED,
      },
    });
    await broadcastWorkOrderChange(tx, organizationId, workOrderId);
    await notifyRemoved(tx, assignment.technicianId, workOrder.title);

    return { workOrder: { id: workOrder.id, status: WorkOrderStatus.CREATED } };
  });
}

interface UpdateWorkOrderAssignmentServiceInput
  extends UpdateWorkOrderAssignmentInput {
  workOrderId: string;
  assignmentId: string;
  organizationId: string;
  actorId: string;
}

const ACTIVE_ASSIGNMENT_STATUSES = [
  "ASSIGNED",
  "ACCEPTED",
  "IN_PROGRESS",
] as const;

const EDITABLE_WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  WorkOrderStatus.ASSIGNED,
  WorkOrderStatus.ACCEPTED,
  WorkOrderStatus.ON_HOLD,
  WorkOrderStatus.REWORK,
];

async function lockTechnicians(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  technicianIds: string[]
): Promise<void> {
  try {
    const uniqueIds = [...new Set(technicianIds)].sort();

    for (const technicianId of uniqueIds) {
      // $executeRaw: the function returns void, which $queryRaw cannot decode.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(
          hashtext(${technicianId})
        )
      `;
    }
  } catch (error) {
    console.error("Failed to lock technician assignments:", error);
    throw error;
  }
}

export async function assignWorkOrder(
  input: AssignWorkOrderServiceInput
) {
  try {
    const {
      workOrderId,
      organizationId,
      actorId,
      technicianId,
      scheduledStart,
      scheduledEnd,
    } = input;

    // A schedule must have both dates or neither date.
    if (
      (scheduledStart === undefined) !==
      (scheduledEnd === undefined)
    ) {
      throw new AppError(
        "Both scheduled start and end are required",
        400,
        "INCOMPLETE_SCHEDULE"
      );
    }

    if (
      scheduledStart &&
      scheduledEnd &&
      scheduledEnd <= scheduledStart
    ) {
      throw new AppError(
        "Scheduled end must be after scheduled start",
        400,
        "INVALID_SCHEDULE_RANGE"
      );
    }

    return await prisma.$transaction(async (tx) => {
      // 1. Verify organization ownership.
      const workOrder = await tx.workOrder.findFirst({
        where: {
          id: workOrderId,
          site: {
            customer: {
              organizationId,
            },
          },
        },
        select: {
          id: true,
          title: true,
          status: true,
          requiredSkills: true,
        },
      });
      if (!workOrder) {
        throw new AppError(
          "Work order not found",
          404,
          "WORK_ORDER_NOT_FOUND"
        );
      }

      // 2. Only CREATED and REOPENED work orders can be initially assigned.
      const allowedStatuses: WorkOrderStatus[] = [
        WorkOrderStatus.CREATED,
        WorkOrderStatus.REOPENED,
      ];

      if (!allowedStatuses.includes(workOrder.status)) {
        throw new AppError(
          "This work order cannot be assigned in its current status",
          409,
          "WORK_ORDER_NOT_ASSIGNABLE"
        );
      }

      // 3. Verify technician membership and account status.
      const technicianMembership = await tx.membership.findFirst({
        where: {
          userId: technicianId,
          organizationId,
          role: "TECHNICIAN",
          user: {
            status: "ACTIVE",
          },
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });

      if (!technicianMembership) {
        throw new AppError(
          "Technician is not an active member of this organization",
          404,
          "TECHNICIAN_NOT_FOUND"
        );
      }

      const technician = technicianMembership.user;

      // 4. Serialize assignment operations for this technician.
      await lockTechnicians(tx, [technicianId]);

      // 5. Prevent duplicate active assignments for this work order.
      const activeAssignment = await tx.assignment.findFirst({
        where: {
          workOrderId,
          unassignedAt: null,
          status: {
            in: [...ACTIVE_ASSIGNMENT_STATUSES],
          },
        },
        select: {
          id: true,
        },
      });

      if (activeAssignment) {
        throw new AppError(
          "This work order already has an active assignment",
          409,
          "ACTIVE_ASSIGNMENT_EXISTS"
        );
      }

      // 6. Check technician schedule conflicts.
      const conflictConditions: Prisma.AssignmentWhereInput[] | undefined =
  scheduledStart && scheduledEnd
    ? [
        { status: "IN_PROGRESS" },
        { scheduledStart: null },
        { scheduledEnd: null },
        {
          scheduledStart: {
            lt: scheduledEnd,
          },
          scheduledEnd: {
            gt: scheduledStart,
          },
        },
      ]
    : undefined;

      const conflictingAssignment = await tx.assignment.findFirst({
        where: {
          technicianId,
          unassignedAt: null,
          status: {
            in: [...ACTIVE_ASSIGNMENT_STATUSES],
          },
          workOrder: {
            site: {
              customer: {
                organizationId,
              },
            },
          },
          ...(conflictConditions
            ? { OR: conflictConditions }
            : {}),
        },
        select: {
          id: true,
          workOrderId: true,
          status: true,
          scheduledStart: true,
          scheduledEnd: true,
        },
      });

      if (conflictingAssignment) {
        throw new AppError(
          "Technician already has an active assignment that conflicts with this schedule",
          409,
          "TECHNICIAN_SCHEDULE_CONFLICT"
        );
      }

      // 7. Compare-and-set work-order status.
      const statusUpdate = await tx.workOrder.updateMany({
        where: {
          id: workOrderId,
          status: workOrder.status,
        },
        data: {
          status: WorkOrderStatus.ASSIGNED,
          ...(scheduledStart && { scheduledStart }),
          ...(scheduledEnd && { scheduledEnd }),
        },
      });

      if (statusUpdate.count !== 1) {
        throw new AppError(
          "Work order was modified by another request. Please retry.",
          409,
          "WORK_ORDER_CONCURRENT_UPDATE"
        );
      }

      // 8. Create assignment.
      const assignment = await tx.assignment.create({
        data: {
          workOrderId,
          technicianId,
          ...(scheduledStart && { scheduledStart }),
          ...(scheduledEnd && { scheduledEnd }),
        },
        include: {
          technician: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });

      // 9. Create audit history.
      await createAuditLog(tx, {
        organizationId,
        actorId,
        workOrderId,
        action: "WORK_ORDER_ASSIGNED",
        entityType: "ASSIGNMENT",
        entityId: assignment.id,
        metadata: {
          technicianId,
          technicianName: technician.name,
          previousStatus: workOrder.status,
          newStatus: WorkOrderStatus.ASSIGNED,
          scheduledStart: scheduledStart?.toISOString() ?? null,
          scheduledEnd: scheduledEnd?.toISOString() ?? null,
        },
      });

      await broadcastWorkOrderChange(tx, organizationId, workOrderId);
      const profile = await tx.technicianProfile.findUnique({ where: { userId: technicianId } });

      // 10. Create notification outbox event.
      await createOutboxEvent(tx, {
        eventType: "WORK_ORDER_ASSIGNED",
        payload: {
          userId: technicianId,
          notificationType: "WORK_ORDER_ASSIGNED",
          notificationPayload: {
            workOrderId,
            workOrderTitle: workOrder.title,
            assignmentId: assignment.id,
            message: `You have been assigned a new work order: ${workOrder.title}`,
          },
        },
      });

      return {
        assignment,
        warnings: technicianFitWarnings(profile, workOrder.requiredSkills, scheduledStart),
        workOrder: {
          id: workOrder.id,
          title: workOrder.title,
          previousStatus: workOrder.status,
          status: WorkOrderStatus.ASSIGNED,
        },
      };
    });
  } catch (error) {
    console.error("Failed to assign work order:", error);
    throw error;
  }
}

export async function updateWorkOrderAssignment(
  input: UpdateWorkOrderAssignmentServiceInput
) {
  try {
    const {
      workOrderId,
      assignmentId,
      organizationId,
      actorId,
      technicianId: requestedTechnicianId,
      scheduledStart: requestedStart,
      scheduledEnd: requestedEnd,
      expectedStatus,
    } = input;

    return await prisma.$transaction(async (tx) => {
      // 1. Verify organization ownership.
      const workOrder = await tx.workOrder.findFirst({
        where: {
          id: workOrderId,
          site: {
            customer: {
              organizationId,
            },
          },
        },
        select: {
          id: true,
          title: true,
          status: true,
        },
      });

      if (!workOrder) {
        throw new AppError(
          "Work order not found",
          404,
          "WORK_ORDER_NOT_FOUND"
        );
      }

      // The caller may require that nothing happened since they looked.
      if (expectedStatus && workOrder.status !== expectedStatus) {
        throw new AppError(
          "The job has moved on, for example the technician accepted it. Refresh and check.",
          409,
          "WORK_ORDER_CONCURRENT_UPDATE"
        );
      }

      // 2. Validate work-order status.
      if (
        !EDITABLE_WORK_ORDER_STATUSES.includes(workOrder.status)
      ) {
        throw new AppError(
          "This work order cannot be rescheduled or reassigned in its current status",
          409,
          "WORK_ORDER_NOT_EDITABLE"
        );
      }

      // 3. Find the active assignment.
      const currentAssignment = await tx.assignment.findFirst({
        where: {
          id: assignmentId,
          workOrderId,
          unassignedAt: null,
          status: {
            in: [...ACTIVE_ASSIGNMENT_STATUSES],
          },
        },
        include: {
          technician: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });

      if (!currentAssignment) {
        throw new AppError(
          "Active assignment not found",
          404,
          "ASSIGNMENT_NOT_FOUND"
        );
      }

      // 4. Never modify work that is being done. A job on hold keeps the
      // IN_PROGRESS assignment status, but nobody is working on it.
      if (
        currentAssignment.status === "IN_PROGRESS" &&
        workOrder.status !== WorkOrderStatus.ON_HOLD
      ) {
        throw new AppError(
          "An in-progress assignment cannot be reassigned or rescheduled",
          409,
          "ASSIGNMENT_IN_PROGRESS"
        );
      }

      const nextTechnicianId =
        requestedTechnicianId ?? currentAssignment.technicianId;

      const nextStart =
        requestedStart ?? currentAssignment.scheduledStart;

      const nextEnd =
        requestedEnd ?? currentAssignment.scheduledEnd;

      // 5. Validate the resulting schedule.
      if ((nextStart === null) !== (nextEnd === null)) {
        throw new AppError(
          "Both scheduled start and end are required",
          400,
          "INCOMPLETE_SCHEDULE"
        );
      }

      if (nextStart && nextEnd && nextEnd <= nextStart) {
        throw new AppError(
          "Scheduled end must be after scheduled start",
          400,
          "INVALID_SCHEDULE_RANGE"
        );
      }

      // 6. Lock old and new technicians in a stable order.
      await lockTechnicians(tx, [
        currentAssignment.technicianId,
        nextTechnicianId,
      ]);

      // 7. Verify target technician membership.
      const technicianMembership = await tx.membership.findFirst({
        where: {
          userId: nextTechnicianId,
          organizationId,
          role: "TECHNICIAN",
          user: {
            status: "ACTIVE",
          },
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });

      if (!technicianMembership) {
        throw new AppError(
          "Technician is not an active member of this organization",
          404,
          "TECHNICIAN_NOT_FOUND"
        );
      }

      const isReassignment =
        nextTechnicianId !== currentAssignment.technicianId;

      // 8. Check target technician conflicts.
      const conflictConditions: Prisma.AssignmentWhereInput[] | undefined =
  nextStart && nextEnd
    ? [
        { status: "IN_PROGRESS" },
        { scheduledStart: null },
        { scheduledEnd: null },
        {
          scheduledStart: {
            lt: nextEnd,
          },
          scheduledEnd: {
            gt: nextStart,
          },
        },
      ]
    : undefined;

      const conflict = await tx.assignment.findFirst({
        where: {
          id: {
            not: assignmentId,
          },
          technicianId: nextTechnicianId,
          unassignedAt: null,
          status: {
            in: [...ACTIVE_ASSIGNMENT_STATUSES],
          },
          workOrder: {
            site: {
              customer: {
                organizationId,
              },
            },
          },
          ...(conflictConditions
            ? { OR: conflictConditions }
            : {}),
        },
        select: {
          id: true,
          workOrderId: true,
          status: true,
          scheduledStart: true,
          scheduledEnd: true,
        },
      });

      if (conflict) {
        throw new AppError(
          "Technician already has an active assignment that conflicts with this schedule",
          409,
          "TECHNICIAN_SCHEDULE_CONFLICT"
        );
      }

      // Start with the current assignment so both branches have
      // the same inferred TypeScript type.
      let assignment = currentAssignment;

      if (isReassignment) {
        // 9A. Close the old assignment while preserving history.
        const closed = await tx.assignment.updateMany({
          where: {
            id: assignmentId,
            workOrderId,
            technicianId: currentAssignment.technicianId,
            unassignedAt: null,
            status: {
              in: [...ACTIVE_ASSIGNMENT_STATUSES],
            },
            scheduledStart: currentAssignment.scheduledStart,
            scheduledEnd: currentAssignment.scheduledEnd,
          },
          data: {
            unassignedAt: new Date(),
            status: "UNASSIGNED",
          },
        });

        if (closed.count !== 1) {
          throw new AppError(
            "Assignment was modified by another request. Please retry.",
            409,
            "ASSIGNMENT_CONCURRENT_UPDATE"
          );
        }

        // 9B. Create a new assignment for the target technician.
        assignment = await tx.assignment.create({
          data: {
            workOrderId,
            technicianId: nextTechnicianId,
            scheduledStart: nextStart,
            scheduledEnd: nextEnd,
          },
          include: {
            technician: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        });
      } else {
        // 9C. Update the existing assignment conditionally.
        const updated = await tx.assignment.updateMany({
          where: {
            id: assignmentId,
            workOrderId,
            technicianId: currentAssignment.technicianId,
            unassignedAt: null,
            status: {
              in: [...ACTIVE_ASSIGNMENT_STATUSES],
            },
            scheduledStart: currentAssignment.scheduledStart,
            scheduledEnd: currentAssignment.scheduledEnd,
          },
          data: {
            ...(requestedStart !== undefined && {
              scheduledStart: requestedStart,
            }),
            ...(requestedEnd !== undefined && {
              scheduledEnd: requestedEnd,
            }),
          },
        });

        if (updated.count !== 1) {
          throw new AppError(
            "Assignment was modified by another request. Please retry.",
            409,
            "ASSIGNMENT_CONCURRENT_UPDATE"
          );
        }

        assignment = await tx.assignment.findUniqueOrThrow({
          where: {
            id: assignmentId,
          },
          include: {
            technician: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        });
      }

      // 10. Synchronize the work-order schedule.
      const workOrderUpdate = await tx.workOrder.updateMany({
        where: {
          id: workOrderId,
          status: workOrder.status,
        },
        data: {
          scheduledStart: nextStart,
          scheduledEnd: nextEnd,
          ...(isReassignment && {
            status: WorkOrderStatus.ASSIGNED,
            holdReason: null,
            version: { increment: 1 },
          }),
        },
      });

      if (workOrderUpdate.count !== 1) {
        throw new AppError(
          "Work order was modified by another request. Please retry.",
          409,
          "WORK_ORDER_CONCURRENT_UPDATE"
        );
      }

      // 11. Create audit history.
      const action = isReassignment
        ? "WORK_ORDER_REASSIGNED"
        : "WORK_ORDER_RESCHEDULED";

      await createAuditLog(tx, {
        organizationId,
        actorId,
        workOrderId,
        action,
        entityType: "ASSIGNMENT",
        entityId: assignment.id,
        metadata: {
          previousAssignmentId: currentAssignment.id,
          previousTechnicianId: currentAssignment.technicianId,
          previousTechnicianName: currentAssignment.technician.name,
          technicianId: nextTechnicianId,
          technicianName: technicianMembership.user.name,
          previousScheduledStart:
            currentAssignment.scheduledStart?.toISOString() ?? null,
          previousScheduledEnd:
            currentAssignment.scheduledEnd?.toISOString() ?? null,
          scheduledStart: nextStart?.toISOString() ?? null,
          scheduledEnd: nextEnd?.toISOString() ?? null,
        },
      });

      await broadcastWorkOrderChange(tx, organizationId, workOrderId);

      // 12. Tell both technicians when reassignment happens.
      if (isReassignment) {
        await notifyRemoved(tx, currentAssignment.technicianId, workOrder.title);

        await createOutboxEvent(tx, {
          eventType: "WORK_ORDER_REASSIGNED",
          payload: {
            userId: nextTechnicianId,
            notificationType: "WORK_ORDER_ASSIGNED",
            notificationPayload: {
              workOrderId,
              workOrderTitle: workOrder.title,
              assignmentId: assignment.id,
              message: `You have been assigned a work order: ${workOrder.title}`,
            },
          },
        });
      }

      return {
        assignment,
        workOrder: {
          id: workOrder.id,
          title: workOrder.title,
          status: isReassignment
            ? WorkOrderStatus.ASSIGNED
            : workOrder.status,
        },
        reassigned: isReassignment,
      };
    });
  } catch (error) {
    console.error("Failed to update work-order assignment:", error);
    throw error;
  }
}
