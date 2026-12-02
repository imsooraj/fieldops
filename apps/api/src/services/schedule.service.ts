import { prisma } from "../config/database.js";
import { AppError } from "../errors/app-error.js";
import { ROLES } from "../constants/roles.js";
import type { AuthContext } from "../types/auth.types.js";
import { planVisits } from "./routing.service.js";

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
          id: true,
          customer: { select: { name: true } },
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

const validPoint = (latitude: number | null, longitude: number | null): boolean =>
  latitude !== null &&
  longitude !== null &&
  Math.abs(latitude) <= 90 &&
  Math.abs(longitude) <= 180;

// An appointment that ends before another starts has to be visited first.
const mustPrecede = (
  a: { scheduledStart: Date; scheduledEnd: Date },
  b: { scheduledStart: Date; scheduledEnd: Date }
) => a.scheduledEnd <= b.scheduledStart;

export async function getRoutePlan(
  auth: AuthContext,
  filters: { from: Date; to: Date; technicianId?: string }
) {
  const requested = technicianFilter(auth, filters.technicianId);
  const technicianId = requested ?? auth.userId;
  const member = await prisma.membership.findFirst({
    where: { userId: technicianId, organizationId: auth.organizationId },
    select: { role: true, user: { select: { name: true, technicianProfile: true } } },
  });

  if (requested && member?.role !== ROLES.TECHNICIAN) {
    throw new AppError("Technician not found", 404, "TECHNICIAN_NOT_FOUND");
  }

  const assignments = await getSchedule(auth, { ...filters, technicianId });
  const visits = assignments.map((assignment) => {
    const { site } = assignment.workOrder;

    return {
      assignmentId: assignment.id,
      workOrderId: assignment.workOrder.id,
      title: assignment.workOrder.title,
      status: assignment.workOrder.status,
      priority: assignment.workOrder.priority,
      customerName: site.customer.name,
      siteId: site.id,
      siteName: site.name,
      address: `${site.address}, ${site.city}`,
      latitude: site.latitude,
      longitude: site.longitude,
      // The query only returns assignments that have both times.
      scheduledStart: assignment.scheduledStart!,
      scheduledEnd: assignment.scheduledEnd!,
    };
  });

  const located = visits.filter(
    (visit): visit is typeof visit & { latitude: number; longitude: number } =>
      validPoint(visit.latitude, visit.longitude)
  );
  // Sites without usable coordinates cannot be ordered, but must not disappear.
  const unlocated = visits
    .filter((visit) => !validPoint(visit.latitude, visit.longitude))
    .map((visit) => ({
      ...visit,
      problem: visit.latitude === null || visit.longitude === null ? "missing" : "invalid",
    }));

  const profile = member?.user.technicianProfile;
  const base =
    profile && validPoint(profile.baseLatitude, profile.baseLongitude)
      ? { latitude: profile.baseLatitude!, longitude: profile.baseLongitude! }
      : null;

  const common = {
    technician: { id: technicianId, name: member?.user.name ?? "" },
    start: base,
    unlocated,
  };
  const empty = {
    source: null,
    fallbackReason: null,
    unreachable: [] as string[],
    totalKm: null,
    totalMinutes: null,
    geometry: null,
    orderLimitedByAppointments: false,
  };
  const unrouted = located.map((visit) => ({
    ...visit,
    legKm: null,
    legMinutes: null,
    lateByMinutes: null,
  }));

  if (visits.length === 0) return { ...common, ...empty, status: "no-visits" as const, stops: [] };
  // Without a starting point there is no route to calculate; list the visits by time.
  if (!base) return { ...common, ...empty, status: "missing-base" as const, stops: unrouted };
  if (located.length === 0) {
    return { ...common, ...empty, status: "no-locations" as const, stops: [] };
  }

  const plan = await planVisits(located, base, mustPrecede);

  return {
    ...common,
    ...plan,
    status: "ok" as const,
    unreachable: plan.unreachable.map((visit) => visit.siteName),
    // Does the drive from the previous appointment fit before this one?
    stops: plan.stops.map((stop, index) => {
      const previous = plan.stops[index - 1];
      const late =
        previous && stop.legMinutes !== null
          ? Math.ceil(
              (previous.scheduledEnd.getTime() +
                stop.legMinutes * 60_000 -
                stop.scheduledStart.getTime()) /
                60_000
            )
          : 0;

      return { ...stop, lateByMinutes: late > 0 ? late : null };
    }),
  };
}
