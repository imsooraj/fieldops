import { prisma } from "../config/database.js";
import { ROLES } from "../constants/roles.js";
import type { AuthContext } from "../types/auth.types.js";
import { planRoute } from "../utils/route-planner.js";

const include = {
  technician: { select: { id: true, name: true } },
  workOrder: {
    select: {
      id: true,
      title: true,
      status: true,
      priority: true,
      site: {
        select: {
          name: true,
          address: true,
          city: true,
          latitude: true,
          longitude: true,
          accessInstructions: true,
        },
      },
    },
  },
} as const;

// Technicians see only their own schedule.
const technicianFilter = (auth: AuthContext, requested?: string) =>
  auth.role === ROLES.TECHNICIAN ? auth.userId : requested;

export async function getSchedule(
  auth: AuthContext,
  filters: { from: Date; to: Date; technicianId?: string }
) {
  return prisma.assignment.findMany({
    where: {
      unassignedAt: null,
      technicianId: technicianFilter(auth, filters.technicianId),
      scheduledStart: { lt: filters.to },
      scheduledEnd: { gt: filters.from },
      workOrder: { site: { customer: { organizationId: auth.organizationId } } },
    },
    orderBy: { scheduledStart: "asc" },
    include,
  });
}

export async function getRoutePlan(
  auth: AuthContext,
  filters: { from: Date; to: Date; technicianId?: string }
) {
  const technicianId = technicianFilter(auth, filters.technicianId) ?? auth.userId;
  const [assignments, profile] = await Promise.all([
    getSchedule(auth, { ...filters, technicianId }),
    prisma.technicianProfile.findFirst({
      where: { userId: technicianId, user: { memberships: { some: { organizationId: auth.organizationId } } } },
    }),
  ]);

  const visits = assignments.map((assignment) => ({
    workOrderId: assignment.workOrder.id,
    title: assignment.workOrder.title,
    siteName: assignment.workOrder.site.name,
    address: `${assignment.workOrder.site.address}, ${assignment.workOrder.site.city}`,
    scheduledStart: assignment.scheduledStart,
    latitude: assignment.workOrder.site.latitude,
    longitude: assignment.workOrder.site.longitude,
  }));

  const located = visits.filter(
    (visit): visit is typeof visit & { latitude: number; longitude: number } =>
      visit.latitude !== null && visit.longitude !== null
  );

  const start =
    profile?.baseLatitude != null && profile.baseLongitude != null
      ? { latitude: profile.baseLatitude, longitude: profile.baseLongitude }
      : undefined;

  return {
    ...planRoute(located, start),
    // Sites without coordinates cannot be ordered, but must not disappear.
    unlocated: visits.filter((visit) => visit.latitude === null || visit.longitude === null),
  };
}
