import {
  optimizeOrder,
  pathCost,
  planRoute,
  type GeoPoint,
  type MustPrecede,
} from "../utils/route-planner.js";

/*
 * Road routing through an OSRM-compatible server (self-hosted or hosted).
 * Without ROUTING_URL, or if the server fails, the straight-line planner is
 * used so technicians always get an order of visits - always labelled, with the
 * reason, so it is never mistaken for a road route.
 */
const MAX_ROAD_STOPS = 25;
const TIMEOUT_MS = 6000;

export type FallbackReason =
  | "not-configured"
  | "timeout"
  | "unavailable"
  | "no-route"
  | "too-many-stops"
  | "invalid-response";

type OsrmTable = { code: string; durations?: (number | null)[][] };
type OsrmRoute = {
  code: string;
  routes?: {
    distance: number;
    duration: number;
    legs: { distance: number; duration: number }[];
    geometry: { coordinates: [number, number][] };
  }[];
};

class RoutingError extends Error {
  constructor(
    readonly reason: FallbackReason,
    message: string,
    readonly unreachable: number[] = []
  ) {
    super(message);
  }
}

const round = (value: number) => Math.round(value * 10) / 10;

async function osrm<T extends { code: string }>(
  service: "table" | "route",
  points: GeoPoint[],
  query: string
): Promise<T> {
  const base = process.env.ROUTING_URL!.replace(/\/+$/, "");
  const profile = process.env.ROUTING_PROFILE || "driving";
  // OSRM expects longitude first.
  const path = points.map((p) => `${p.longitude},${p.latitude}`).join(";");
  let response: Response;
  let body: T | undefined;

  try {
    response = await fetch(`${base}/${service}/v1/${profile}/${path}?${query}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // OSRM explains "no route" in the body of an error response.
    body = (await response.json().catch(() => undefined)) as T | undefined;
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";

    throw new RoutingError(
      timedOut ? "timeout" : "unavailable",
      timedOut ? "Routing server timed out" : "Routing server could not be reached"
    );
  }

  if (body?.code === "NoRoute" || body?.code === "NoSegment") {
    throw new RoutingError("no-route", `Routing server answered ${body.code}`);
  }
  if (!response.ok) {
    throw new RoutingError("unavailable", `Routing server answered ${response.status}`);
  }
  if (body?.code !== "Ok") {
    throw new RoutingError("invalid-response", "Routing server sent an unexpected answer");
  }

  return body;
}

async function planByRoad<T extends GeoPoint>(
  stops: T[],
  start: GeoPoint | undefined,
  mustPrecede: MustPrecede<T> | undefined
) {
  const points: GeoPoint[] = start ? [start, ...stops] : [...stops];
  const offset = start ? 1 : 0;
  const { durations } = await osrm<OsrmTable>("table", points, "annotations=duration");

  if (!durations || durations.length !== points.length) {
    throw new RoutingError("invalid-response", "Routing server sent no travel times");
  }

  // Which stops cannot be driven to from the first point.
  const unreachable = stops
    .map((_, index) => index)
    .filter((index) => durations[0]![index + offset] === null);

  if (durations.some((row) => row.some((value) => value === null))) {
    throw new RoutingError("no-route", "Some visits cannot be reached by road", unreachable);
  }

  const cost = durations as number[][];
  // The first point is fixed: the technician's base, or the first scheduled visit.
  const before: MustPrecede<number> | undefined =
    mustPrecede &&
    ((a, b) => a >= offset && b >= offset && mustPrecede(stops[a - offset]!, stops[b - offset]!));
  const order = optimizeOrder(cost, before);
  const limited = Boolean(
    before && pathCost(cost, optimizeOrder(cost)) < pathCost(cost, order) - 1e-9
  );
  const ordered = order.map((index) => points[index]!);
  const route = (await osrm<OsrmRoute>("route", ordered, "overview=full&geometries=geojson"))
    .routes?.[0];

  if (!route || route.legs.length !== ordered.length - 1) {
    throw new RoutingError("invalid-response", "Routing server returned no route");
  }

  return {
    source: "road" as const,
    fallbackReason: null,
    unreachable: [] as T[],
    orderLimitedByAppointments: limited,
    stops: order.slice(offset).map((pointIndex, position) => {
      // Without a base, the first visit has no leg leading to it.
      const leg = route.legs[position + offset - 1];

      return {
        ...stops[pointIndex - offset]!,
        legKm: leg ? round(leg.distance / 1000) : 0,
        legMinutes: leg ? Math.round(leg.duration / 60) : 0,
      };
    }),
    totalKm: round(route.distance / 1000),
    totalMinutes: Math.round(route.duration / 60),
    geometry: route.geometry.coordinates.map(
      ([longitude, latitude]) => [latitude, longitude] as [number, number]
    ),
  };
}

function planStraight<T extends GeoPoint>(
  stops: T[],
  start: GeoPoint | undefined,
  mustPrecede: MustPrecede<T> | undefined,
  fallbackReason: FallbackReason,
  unreachable: T[]
) {
  const plan = planRoute(stops, start, mustPrecede);
  const free = mustPrecede ? planRoute(stops, start) : plan;

  return {
    source: "straight-line" as const,
    fallbackReason,
    unreachable,
    orderLimitedByAppointments: free.totalKm < plan.totalKm,
    stops: plan.stops.map((stop) => ({ ...stop, legMinutes: null })),
    totalKm: plan.totalKm,
    totalMinutes: null,
    geometry: null,
  };
}

export async function planVisits<T extends GeoPoint>(
  stops: T[],
  start?: GeoPoint,
  mustPrecede?: MustPrecede<T>
) {
  const straight = (reason: FallbackReason, unreachable: T[] = []) =>
    planStraight(stops, start, mustPrecede, reason, unreachable);

  if (!process.env.ROUTING_URL) return straight("not-configured");
  if (stops.length > MAX_ROAD_STOPS) return straight("too-many-stops");
  // One point on its own has no road to calculate.
  if (stops.length === 0 || stops.length + (start ? 1 : 0) < 2) return straight("no-route");

  try {
    return await planByRoad(stops, start, mustPrecede);
  } catch (error) {
    console.error("Road routing failed:", error instanceof Error ? error.message : error);

    return error instanceof RoutingError
      ? straight(error.reason, error.unreachable.map((index) => stops[index]!))
      : straight("invalid-response");
  }
}
