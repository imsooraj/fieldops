import { describe, expect, it } from "vitest";

import { WORK_ORDER_TRANSITIONS } from "../../src/constants/work-order-transitions.js";
import { WORK_ORDER_ROLE_TRANSITIONS } from "../../src/constants/work-order-role-transitions.js";
import { canTransitionWorkOrderStatus } from "../../src/utils/work-order-workflow.js";
import { canRolePerformWorkOrderTransition } from "../../src/utils/work-order-authorization.js";
import { detectMimeType } from "../../src/utils/file-type.js";
import { generateRequestHash } from "../../src/utils/request-hash.js";
import { distanceKm, planRoute } from "../../src/utils/route-planner.js";
import { isSlaBreached, slaTrend, weekStart } from "../../src/utils/sla-metrics.js";
import { technicianFitWarnings } from "../../src/utils/technician-fit.js";

describe("work-order lifecycle", () => {
  it("rejects invalid transitions", () => {
    expect(canTransitionWorkOrderStatus("CREATED", "COMPLETED")).toBe(false);
    expect(canTransitionWorkOrderStatus("CLOSED", "IN_PROGRESS")).toBe(false);
    expect(canTransitionWorkOrderStatus("SUBMITTED", "APPROVED")).toBe(true);
    expect(canTransitionWorkOrderStatus("DRAFT", "CREATED")).toBe(true);
  });

  it("never grants a role a transition the workflow forbids", () => {
    for (const map of Object.values(WORK_ORDER_ROLE_TRANSITIONS)) {
      for (const [from, targets] of Object.entries(map)) {
        for (const to of targets) {
          expect(WORK_ORDER_TRANSITIONS[from as keyof typeof WORK_ORDER_TRANSITIONS]).toContain(to);
        }
      }
    }
  });

  it("keeps the technician's own steps from administrators", () => {
    expect(canRolePerformWorkOrderTransition("ADMIN", "ASSIGNED", "ACCEPTED")).toBe(false);
    expect(canRolePerformWorkOrderTransition("ADMIN", "ACCEPTED", "IN_PROGRESS")).toBe(false);
    expect(canRolePerformWorkOrderTransition("ADMIN", "IN_PROGRESS", "ON_HOLD")).toBe(false);
    expect(canRolePerformWorkOrderTransition("ADMIN", "IN_PROGRESS", "COMPLETED")).toBe(false);
    expect(canRolePerformWorkOrderTransition("ADMIN", "ASSIGNED", "CANCELLED")).toBe(true);
    expect(canRolePerformWorkOrderTransition("ADMIN", "SUBMITTED", "APPROVED")).toBe(true);
  });

  it("separates technician and supervisor powers", () => {
    expect(canRolePerformWorkOrderTransition("TECHNICIAN", "SUBMITTED", "APPROVED")).toBe(false);
    expect(canRolePerformWorkOrderTransition("MANAGER", "SUBMITTED", "APPROVED")).toBe(true);
    expect(canRolePerformWorkOrderTransition("MANAGER", "APPROVED", "CLOSED")).toBe(true);
    expect(canRolePerformWorkOrderTransition("CUSTOMER", "DRAFT", "CREATED")).toBe(false);
  });
});

describe("upload content detection", () => {
  it("trusts bytes rather than names", () => {
    expect(detectMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectMimeType(Buffer.from("%PDF-1.7"))).toBe("application/pdf");
    expect(detectMimeType(Buffer.from("<script>alert(1)</script>"))).toBeNull();
  });
});

describe("idempotency hashing", () => {
  it("ignores key order but not values", () => {
    expect(generateRequestHash({ a: 1, b: 2 })).toBe(generateRequestHash({ b: 2, a: 1 }));
    expect(generateRequestHash({ a: 1 })).not.toBe(generateRequestHash({ a: 2 }));
  });
});

describe("route planning", () => {
  const near = { id: "near", latitude: 10.0, longitude: 76.3 };
  const far = { id: "far", latitude: 11.0, longitude: 76.3 };

  it("visits the closest stop first", () => {
    const plan = planRoute([far, near], { latitude: 9.9, longitude: 76.3 });
    expect(plan.stops.map((stop) => stop.id)).toEqual(["near", "far"]);
    expect(plan.totalKm).toBeGreaterThan(100);
  });

  it("measures distance symmetrically", () => {
    expect(distanceKm(near, far)).toBeCloseTo(distanceKm(far, near));
    expect(distanceKm(near, near)).toBe(0);
  });
});

describe("SLA metrics", () => {
  const record = {
    createdAt: new Date("2026-11-25T08:00:00Z"),
    resolutionDueAt: new Date("2026-11-25T12:00:00Z"),
    resolvedAt: new Date("2026-11-25T13:00:00Z"),
  };

  it("detects breaches", () => {
    expect(isSlaBreached(record)).toBe(true);
    expect(isSlaBreached({ ...record, resolutionDueAt: null })).toBe(false);
  });

  it("groups compliance by week", () => {
    expect(weekStart(record.createdAt)).toBe("2026-11-23");
    expect(slaTrend([record, { ...record, resolvedAt: record.createdAt }])).toEqual([
      { week: "2026-11-23", total: 2, breached: 1, compliancePercent: 50 },
    ]);
  });
});

describe("technician fit", () => {
  it("warns about missing skills without blocking", () => {
    const profile = { skills: ["hvac"], workDays: [1, 2, 3, 4, 5], isAvailable: true };
    expect(technicianFitWarnings(profile, ["HVAC"])).toEqual([]);
    expect(technicianFitWarnings(profile, ["Plumbing"])).toEqual(["Missing skills: Plumbing"]);
  });
});
