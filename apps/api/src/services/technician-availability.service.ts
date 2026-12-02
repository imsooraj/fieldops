
import { prisma } from "../config/database.js";
import type { TechnicianAvailabilityQuery } from "../validators/technician-availability.validator.js";

const ACTIVE_ASSIGNMENT_STATUSES = [
  "ASSIGNED",
  "ACCEPTED",
  "IN_PROGRESS",
] as const;

type AvailabilityStatus =
  | "AVAILABLE"
  | "BUSY"
  | "ON_JOB"
  | "UNSCHEDULED";

export async function getTechnicianAvailability(
  organizationId: string,
  filters: TechnicianAvailabilityQuery
) {
  const technicians = await loadTechnicianAvailability(organizationId, filters);

  // Team and the full job list are only needed by the paged directory.
  return technicians.map(({ team: _team, assignments: _assignments, ...technician }) => technician);
}

export async function loadTechnicianAvailability(
  organizationId: string,
  filters: TechnicianAvailabilityQuery & { technicianId?: string }
) {
  try {
    const { start, end, excludeWorkOrderId, technicianId } = filters;

    const technicians = await prisma.user.findMany({
      where: {
        status: "ACTIVE",
        ...(technicianId && { id: technicianId }),
        memberships: {
          some: {
            organizationId,
            role: "TECHNICIAN",
          },
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        memberships: {
          where: { organizationId },
          select: { team: { select: { id: true, name: true } } },
        },
        technicianProfile: {
          select: { skills: true, workDays: true, dayStart: true, dayEnd: true, isAvailable: true },
        },
        assignments: {
          where: {
            unassignedAt: null,
            ...(excludeWorkOrderId && { workOrderId: { not: excludeWorkOrderId } }),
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
          },
          select: {
            id: true,
            status: true,
            scheduledStart: true,
            scheduledEnd: true,
            workOrder: {
              select: {
                id: true,
                title: true,
                status: true,
              },
            },
          },
          orderBy: {
            scheduledStart: "asc",
          },
        },
      },
      orderBy: {
        name: "asc",
      },
    });

    return technicians.map((technician) => {
      const assignments = technician.assignments;

      const currentJob = assignments.find(
        (assignment) => assignment.status === "IN_PROGRESS"
      );

      // Assignments without complete schedule information.
      const unscheduledAssignments = assignments.filter(
        (assignment) =>
          !assignment.scheduledStart ||
          !assignment.scheduledEnd
      );

      // Only scheduled assignments that overlap the requested
      // time window are considered actual schedule conflicts.
      const conflictingAssignments = assignments.filter(
        (assignment) => {
          if (
            assignment.status === "IN_PROGRESS" ||
            !assignment.scheduledStart ||
            !assignment.scheduledEnd
          ) {
            return false;
          }

          return (
            assignment.scheduledStart < end &&
            assignment.scheduledEnd > start
          );
        }
      );

      let availability: AvailabilityStatus = "AVAILABLE";

      if (currentJob) {
        availability = "ON_JOB";
      } else if (conflictingAssignments.length > 0) {
        availability = "BUSY";
      } else if (unscheduledAssignments.length > 0) {
        availability = "UNSCHEDULED";
      }

      return {
        id: technician.id,
        name: technician.name,
        email: technician.email,

        availability,
        skills: technician.technicianProfile?.skills ?? [],
        profile: technician.technicianProfile,

        workload: {
          activeAssignments: assignments.length,
          conflictingAssignments:
            conflictingAssignments.length,
          unscheduledAssignments:
            unscheduledAssignments.length,
        },

        team: technician.memberships[0]?.team ?? null,
        assignments: assignments.map((assignment) => ({
          assignmentId: assignment.id,
          workOrderId: assignment.workOrder.id,
          workOrderTitle: assignment.workOrder.title,
          status: assignment.workOrder.status,
          scheduledStart: assignment.scheduledStart,
          scheduledEnd: assignment.scheduledEnd,
        })),

        currentJob: currentJob
          ? {
              workOrderId: currentJob.workOrder.id,
              title: currentJob.workOrder.title,
            }
          : null,

        conflicts: conflictingAssignments.map(
          (assignment) => ({
            assignmentId: assignment.id,
            workOrderId: assignment.workOrder.id,
            workOrderTitle: assignment.workOrder.title,
            status: assignment.status,
            scheduledStart: assignment.scheduledStart,
            scheduledEnd: assignment.scheduledEnd,
          })
        ),

        unscheduledAssignments:
          unscheduledAssignments.map((assignment) => ({
            assignmentId: assignment.id,
            workOrderId: assignment.workOrder.id,
            workOrderTitle: assignment.workOrder.title,
            status: assignment.status,
            scheduledStart: assignment.scheduledStart,
            scheduledEnd: assignment.scheduledEnd,
          })),
      };
    });
  } catch (error) {
    console.error(
      "Failed to fetch technician availability:",
      error
    );

    throw error;
  }
}
