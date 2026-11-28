import { prisma } from "../config/database.js";
import { WorkOrderStatus } from "../generated/prisma/client.js";
import { ROLES } from "../constants/roles.js";
import type { AuthContext } from "../types/auth.types.js";
import { inOrganization, workOrderScope } from "../utils/scope.js";
import { isSlaBreached, slaTrend } from "../utils/sla-metrics.js";
import { OPEN_STATUSES } from "./work-orders.service.js";

const card = {
  id: true,
  title: true,
  status: true,
  priority: true,
  createdAt: true,
  scheduledStart: true,
  scheduledEnd: true,
  site: { select: { name: true, customer: { select: { name: true } } } },
} as const;

// Role-specific overview: every query goes through the caller's scope.
export async function getDashboardSummary(auth: AuthContext) {
  const now = new Date();
  const nextWeek = new Date(now.getTime() + 7 * 86_400_000);
  const scope = workOrderScope(auth);
  const overdue = { AND: [scope, { status: { in: OPEN_STATUSES }, scheduledEnd: { lt: now } }] };
  const upcoming = {
    AND: [scope, { status: { in: OPEN_STATUSES }, scheduledStart: { gte: now, lte: nextWeek } }],
  };

  const [statusGroups, overdueCount, overdueList, upcomingCount, upcomingList, recent, activity] =
    await Promise.all([
      prisma.workOrder.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
      prisma.workOrder.count({ where: overdue }),
      prisma.workOrder.findMany({ where: overdue, orderBy: { scheduledEnd: "asc" }, take: 10, select: card }),
      prisma.workOrder.count({ where: upcoming }),
      prisma.workOrder.findMany({ where: upcoming, orderBy: { scheduledStart: "asc" }, take: 10, select: card }),
      prisma.workOrder.findMany({ where: scope, orderBy: { createdAt: "desc" }, take: 5, select: card }),
      auth.role === ROLES.CUSTOMER
        ? Promise.resolve([])
        : prisma.auditLog.findMany({
            where: {
              organizationId: auth.organizationId,
              workOrderId: { not: null },
              ...(auth.role === ROLES.TECHNICIAN && { workOrder: scope }),
            },
            orderBy: { createdAt: "desc" },
            take: 8,
            include: {
              actor: { select: { name: true } },
              workOrder: { select: { id: true, title: true } },
            },
          }),
    ]);

  const statusCounts: Partial<Record<WorkOrderStatus, number>> = Object.fromEntries(
    statusGroups.map((group) => [group.status, group._count._all])
  );

  return {
    role: auth.role,
    totalWorkOrders: statusGroups.reduce((sum, group) => sum + group._count._all, 0),
    overdueCount,
    upcomingCount,
    inProgressCount: statusCounts.IN_PROGRESS ?? 0,
    pendingReviewCount: statusCounts.SUBMITTED ?? 0,
    statusCounts,
    overdueWorkOrders: overdueList,
    upcomingWorkOrders: upcomingList,
    recentWorkOrders: recent,
    recentActivity: activity,
  };
}

export async function getAnalytics(organizationId: string, days: number) {
  const now = new Date();
  const since = new Date(now.getTime() - days * 86_400_000);
  const org = inOrganization(organizationId);

  const [byStatus, byPriority, overdueCount, records, assignments, reviews] = await Promise.all([
    prisma.workOrder.groupBy({ by: ["status"], where: org, _count: { _all: true } }),
    prisma.workOrder.groupBy({ by: ["priority"], where: org, _count: { _all: true } }),
    prisma.workOrder.count({
      where: { ...org, status: { in: OPEN_STATUSES }, scheduledEnd: { lt: now } },
    }),
    prisma.workOrder.findMany({
      where: { ...org, createdAt: { gte: since } },
      select: {
        createdAt: true,
        resolutionDueAt: true,
        resolvedAt: true,
        responseDueAt: true,
        firstRespondedAt: true,
      },
    }),
    prisma.assignment.findMany({
      where: { workOrder: org, assignedAt: { gte: since } },
      select: {
        status: true,
        unassignedAt: true,
        technician: { select: { id: true, name: true } },
        workOrder: { select: { createdAt: true, completedAt: true } },
      },
    }),
    prisma.review.findMany({
      where: { serviceReport: { workOrder: org }, reviewedAt: { gte: since } },
      select: { decision: true, serviceReport: { select: { technicianId: true } } },
    }),
  ]);

  const workload = new Map<
    string,
    { technicianId: string; name: string; active: number; completed: number; hours: number; rework: number }
  >();

  for (const assignment of assignments) {
    const entry = workload.get(assignment.technician.id) ?? {
      technicianId: assignment.technician.id,
      name: assignment.technician.name,
      active: 0,
      completed: 0,
      hours: 0,
      rework: 0,
    };

    if (assignment.status === "COMPLETED") {
      entry.completed += 1;
      const { createdAt, completedAt } = assignment.workOrder;
      if (completedAt) entry.hours += (completedAt.getTime() - createdAt.getTime()) / 3_600_000;
    } else if (!assignment.unassignedAt) {
      entry.active += 1;
    }

    workload.set(assignment.technician.id, entry);
  }

  for (const review of reviews) {
    const entry = workload.get(review.serviceReport.technicianId);
    if (entry && review.decision === "REWORK") entry.rework += 1;
  }

  const withSla = records.filter((record) => record.resolutionDueAt);
  const breached = withSla.filter((record) => isSlaBreached(record, now)).length;
  const responseTracked = records.filter((record) => record.responseDueAt);
  const responseMet = responseTracked.filter(
    (record) => (record.firstRespondedAt ?? now) <= record.responseDueAt!
  ).length;
  const percent = (part: number, whole: number) =>
    whole === 0 ? null : Math.round((part / whole) * 100);

  return {
    periodDays: days,
    overdueCount,
    statusDistribution: byStatus.map((g) => ({ label: g.status, count: g._count._all })),
    priorityDistribution: byPriority.map((g) => ({ label: g.priority, count: g._count._all })),
    sla: {
      resolutionCompliancePercent: percent(withSla.length - breached, withSla.length),
      responseCompliancePercent: percent(responseMet, responseTracked.length),
      breached,
      trend: slaTrend(records, now),
    },
    technicians: [...workload.values()]
      .map(({ hours, ...entry }) => ({
        ...entry,
        averageResolutionHours: entry.completed ? Math.round((hours / entry.completed) * 10) / 10 : null,
      }))
      .sort((a, b) => b.active - a.active || b.completed - a.completed),
  };
}
