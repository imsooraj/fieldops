export type Point = { latitude: number; longitude: number };

export type Visit = {
  assignmentId: string;
  workOrderId: string;
  title: string;
  status: string;
  priority: string;
  customerName: string;
  siteId: string;
  siteName: string;
  address: string;
  scheduledStart: string;
  scheduledEnd: string;
};

export type RouteStop = Visit &
  Point & {
    legKm: number | null;
    legMinutes: number | null;
    lateByMinutes: number | null;
  };

export type FallbackReason =
  | "not-configured"
  | "timeout"
  | "unavailable"
  | "no-route"
  | "too-many-stops"
  | "invalid-response";

export type RoutePlan = {
  status: "ok" | "no-visits" | "no-locations" | "missing-base";
  source: "road" | "straight-line" | null;
  fallbackReason: FallbackReason | null;
  unreachable: string[];
  totalKm: number | null;
  totalMinutes: number | null;
  geometry: [number, number][] | null;
  orderLimitedByAppointments: boolean;
  technician: { id: string; name: string };
  start: Point | null;
  stops: RouteStop[];
  unlocated: (Visit & { problem: "missing" | "invalid" })[];
};
