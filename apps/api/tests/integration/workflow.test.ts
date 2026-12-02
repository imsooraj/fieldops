import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import app from "../../src/app.js";
import { prisma } from "../../src/config/database.js";
import { hashPassword } from "../../src/utils/password.js";
import { processPendingOutboxEvents } from "../../src/workers/outbox.worker.js";
import { runMonitoring } from "../../src/jobs/monitoring.job.js";
import { generateDueMaintenance } from "../../src/services/maintenance.service.js";

const PASSWORD = "integration-test-password";
// Smallest valid PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

type Agent = ReturnType<typeof request.agent>;

const ids = {} as Record<string, string>;
const users = {} as Record<
  "admin" | "dispatcher" | "manager" | "technician" | "otherTechnician" | "customer" | "outsider",
  Agent
>;

async function createUser(email: string, role: string, organizationId: string, customerId?: string) {
  const user = await prisma.user.create({
    data: {
      email,
      name: email.split("@")[0]!,
      passwordHash: await hashPassword(PASSWORD),
      memberships: { create: { organizationId, role, customerId } },
    },
  });
  const agent = request.agent(app);
  await agent.post("/api/v1/auth/login").send({ email, password: PASSWORD }).expect(200);

  return { user, agent };
}

beforeAll(async () => {
  const org = await prisma.organization.create({ data: { name: "Org A" } });
  const other = await prisma.organization.create({ data: { name: "Org B" } });
  const customer = await prisma.customer.create({ data: { name: "Acme", organizationId: org.id } });
  const site = await prisma.site.create({
    data: { customerId: customer.id, name: "HQ", address: "1 Road", city: "Kochi", country: "India" },
  });
  const asset = await prisma.asset.create({ data: { siteId: site.id, name: "AC", type: "HVAC" } });
  Object.assign(ids, { org: org.id, customer: customer.id, site: site.id, asset: asset.id });

  for (const [key, role] of [
    ["admin", "ADMIN"],
    ["dispatcher", "DISPATCHER"],
    ["manager", "MANAGER"],
    ["technician", "TECHNICIAN"],
    ["otherTechnician", "TECHNICIAN"],
    ["customer", "CUSTOMER"],
  ] as const) {
    const { user, agent } = await createUser(
      `${key.toLowerCase()}@a.test`,
      role,
      org.id,
      role === "CUSTOMER" ? customer.id : undefined
    );
    ids[key] = user.id;
    users[key] = agent;
  }

  users.outsider = (await createUser("admin@b.test", "ADMIN", other.id)).agent;
});

afterAll(() => prisma.$disconnect());

describe("authentication and platform safety", () => {
  it("rejects anonymous and wrong-password requests", async () => {
    await request(app).get("/api/v1/work-orders").expect(401);
    await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "admin@a.test", password: "wrong-password" })
      .expect(401);
  });

  it("returns safe errors for unknown routes and invalid input", async () => {
    const missing = await users.admin.get("/api/v1/nope").expect(404);
    expect(missing.body.code).toBe("ROUTE_NOT_FOUND");

    const invalid = await users.dispatcher.post("/api/v1/work-orders").send({}).expect(400);
    expect(invalid.body.errors.title).toBeDefined();
  });

  it("refuses state changes from a foreign origin", async () => {
    await users.admin
      .post("/api/v1/organization/teams")
      .set("Origin", "https://evil.example")
      .send({ name: "x team" })
      .expect(403);
  });

  it("rejects an expired session", async () => {
    const { agent, user } = await createUser("expired@a.test", "MANAGER", ids.org!);
    await prisma.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const response = await agent.get("/api/v1/me").expect(401);
    expect(response.body.code).toBe("SESSION_EXPIRED");
  });

  it("exposes /me and rotates the session on refresh", async () => {
    const { agent } = await createUser("rotate@a.test", "MANAGER", ids.org!);
    const first = await agent.get("/api/v1/me").expect(200);
    expect(first.body.data.membership.role).toBe("MANAGER");

    await agent.post("/api/v1/auth/refresh").expect(200);
    await agent.get("/api/v1/me").expect(200);
  });
});

describe("end-to-end workflow: create, assign, execute, report, review, close", () => {
  it("dispatcher creates a work order; technicians cannot", async () => {
    await users.technician
      .post("/api/v1/work-orders")
      .send({ siteId: ids.site, title: "Not allowed" })
      .expect(403);

    const created = await users.dispatcher
      .post("/api/v1/work-orders")
      .send({ siteId: ids.site, assetId: ids.asset, title: "AC maintenance", priority: "HIGH" })
      .expect(201);
    ids.workOrder = created.body.data.id;
    expect(created.body.data.status).toBe("CREATED");
  });

  it("isolates organizations", async () => {
    await users.outsider.get(`/api/v1/work-orders/${ids.workOrder}`).expect(404);
    await users.outsider.get(`/api/v1/customers/${ids.customer}`).expect(404);
    const list = await users.outsider.get("/api/v1/work-orders").expect(200);
    expect(list.body.data).toHaveLength(0);
  });

  it("detects concurrent edits through the version number", async () => {
    const url = `/api/v1/work-orders/${ids.workOrder}`;
    await users.dispatcher.patch(url).send({ version: 0, title: "AC maintenance visit" }).expect(200);
    const stale = await users.dispatcher.patch(url).send({ version: 0, title: "Stale" }).expect(409);
    expect(stale.body.code).toBe("WORK_ORDER_VERSION_CONFLICT");
  });

  it("assigns a technician, who alone sees the job", async () => {
    await users.dispatcher
      .post(`/api/v1/work-orders/${ids.workOrder}/assignments`)
      .send({ technicianId: ids.technician })
      .expect(201);

    const mine = await users.technician.get("/api/v1/work-orders").expect(200);
    expect(mine.body.data.map((w: { id: string }) => w.id)).toContain(ids.workOrder);
    await users.otherTechnician.get(`/api/v1/work-orders/${ids.workOrder}`).expect(404);
    await users.otherTechnician.post(`/api/v1/work-orders/${ids.workOrder}/accept`).expect(403);
  });

  it("cannot skip the workflow through the generic status endpoint", async () => {
    const response = await users.admin
      .patch(`/api/v1/work-orders/${ids.workOrder}/status`)
      .send({ nextStatus: "APPROVED" })
      .expect(409);
    expect(response.body.code).toBe("DEDICATED_WORKFLOW_REQUIRED");
  });

  it("accepts and starts the job", async () => {
    const url = `/api/v1/work-orders/${ids.workOrder}`;
    await users.technician.post(`${url}/start`).expect(409);
    await users.technician.post(`${url}/accept`).expect(200);
    await users.technician.post(`${url}/start`).expect(200);

    const detail = await users.technician.get(url).expect(200);
    expect(detail.body.data.availableActions).toContain("inspect");
  });

  it("validates evidence uploads", async () => {
    const url = `/api/v1/work-orders/${ids.workOrder}/attachments`;
    await users.technician
      .post(url)
      .attach("files", Buffer.from("<script/>"), { filename: "x.png", contentType: "image/png" })
      .expect(400);

    const uploaded = await users.technician.post(url).attach("files", PNG, "photo.png").expect(201);
    ids.attachment = uploaded.body.data[0].id;

    await users.technician.get(`${url}/${ids.attachment}/content`).expect(200);
    await users.outsider.get(`${url}/${ids.attachment}/content`).expect(404);
  });

  it("enforces required answers and safety escalation", async () => {
    const template = await users.admin
      .post("/api/v1/checklist-templates")
      .send({ templateCode: "SAFE", name: "Safety checks" })
      .expect(201);
    const templateId = template.body.data.id;
    const item = await users.admin
      .post(`/api/v1/checklist-templates/${templateId}/items`)
      .send({ question: "Power isolated?", responseType: "YES_NO", isSafetyCritical: true })
      .expect(201);
    await users.admin.patch(`/api/v1/checklist-templates/${templateId}/publish`).expect(200);

    const base = `/api/v1/work-orders/${ids.workOrder}/inspections`;
    const started = await users.technician.post(base).send({ templateId }).expect(201);
    const inspection = `${base}/${started.body.data.id}`;

    const missing = await users.technician.post(`${inspection}/submit`).expect(400);
    expect(missing.body.code).toBe("REQUIRED_CHECKLIST_ITEMS_MISSING");

    await users.technician
      .put(`${inspection}/items/${item.body.data.id}`)
      .send({ response: false })
      .expect(200);
    const blocked = await users.technician.post(`${inspection}/submit`).expect(409);
    expect(blocked.body.code).toBe("SAFETY_CRITICAL_FAILURE");

    await users.technician
      .put(`/api/v1/work-orders/${ids.workOrder}/inspection-results`)
      .send({
        inspectionId: started.body.data.id,
        results: [{ itemId: item.body.data.id, response: false, notes: "Isolator stuck" }],
      })
      .expect(200);

    await users.technician
      .post(`${inspection}/submit`)
      .send({ escalationNote: "Isolator faulty; supervisor informed on site." })
      .expect(200);
  });

  it("records material usage exactly once per idempotency key", async () => {
    const item = await users.admin
      .post("/api/v1/inventory-items")
      .send({ sku: "flt-1", name: "Filter", unit: "pcs", lowStockAt: 3 })
      .expect(201);
    ids.item = item.body.data.id;
    await users.admin
      .post(`/api/v1/inventory-items/${ids.item}/receive`)
      .send({ quantity: 5 })
      .expect(201);

    const key = randomUUID();
    const use = () =>
      users.technician
        .post(`/api/v1/work-orders/${ids.workOrder}/material-usage`)
        .set("Idempotency-Key", key)
        .send({ inventoryItemId: ids.item, quantity: 3 });

    await use().expect(201);
    const replay = await use().expect(201);
    expect(replay.headers["idempotency-replayed"]).toBe("true");

    const stock = await prisma.inventoryItem.findUniqueOrThrow({ where: { id: ids.item } });
    expect(stock.currentStock.toString()).toBe("2");

    const low = await users.admin.get("/api/v1/inventory-items/low-stock").expect(200);
    expect(JSON.stringify(low.body)).toContain("FLT-1");
  });

  it("completes and submits a report once, even when retried", async () => {
    const url = `/api/v1/work-orders/${ids.workOrder}`;
    await users.technician.post(`${url}/complete`).expect(200);

    const key = randomUUID();
    const submit = () =>
      users.technician
        .post(`${url}/service-reports`)
        .set("Idempotency-Key", key)
        .send({
          notes: "Replaced the filter and tested cooling.",
          diagnosis: "Clogged filter",
          signature: { signerName: "Site Lead", dataUrl: `data:image/png;base64,${PNG.toString("base64")}` },
        });

    const first = await submit().expect(201);
    ids.report = first.body.data.serviceReport.id;
    await submit().expect(201);

    expect(await prisma.serviceReport.count({ where: { workOrderId: ids.workOrder } })).toBe(1);
    // Evidence is now locked to the submitted report.
    await users.technician.delete(`${url}/attachments/${ids.attachment}`).expect(409);
  });

  it("only a supervisor can review, and rework keeps history", async () => {
    const url = `/api/v1/work-orders/${ids.workOrder}`;
    await users.technician.post(`${url}/reviews`).send({ decision: "APPROVED" }).expect(403);

    const queue = await users.manager.get("/api/v1/reviews/queue").expect(200);
    expect(queue.body.data).toHaveLength(1);

    await users.manager.post(`${url}/reviews`).send({ decision: "REWORK" }).expect(400);
    await users.manager
      .post(`/api/v1/service-reports/${ids.report}/review`)
      .send({ decision: "REWORK", comments: "Attach a photo of the new filter" })
      .expect(201);

    await users.technician.post(`${url}/start`).expect(200);
    await users.technician.post(`${url}/complete`).expect(200);
    await users.technician
      .post(`${url}/reports`)
      .set("Idempotency-Key", randomUUID())
      .send({ notes: "Added the requested filter photo." })
      .expect(201);
    await users.manager.post(`${url}/reviews`).send({ decision: "APPROVED" }).expect(201);

    const reports = await users.manager.get(`${url}/reports`).expect(200);
    expect(reports.body.data).toHaveLength(2);
    expect(reports.body.data[1].reviews[0].decision).toBe("REWORK");
  });

  it("closes the job and retains a full audit history", async () => {
    const url = `/api/v1/work-orders/${ids.workOrder}`;
    await users.manager.post(`${url}/close`).expect(200);

    const audit = await users.manager.get(`${url}/audit-history?limit=100`).expect(200);
    const actions = audit.body.data.map((entry: { action: string }) => entry.action);

    for (const action of [
      "WORK_ORDER_CREATED",
      "WORK_ORDER_ASSIGNED",
      "WORK_ORDER_STATUS_CHANGED",
      "SERVICE_REPORT_SUBMITTED",
      "SERVICE_REPORT_APPROVED",
      "WORK_ORDER_CLOSED",
    ]) {
      expect(actions).toContain(action);
    }

    await users.manager.get(`${url}/audit`).expect(200);
  });
});

describe("customer portal", () => {
  it("limits a customer to their own records", async () => {
    await users.customer.get("/api/v1/customers").expect(403);
    await users.customer.get(`/api/v1/work-orders/${ids.workOrder}/reports`).expect(403);
    await users.customer.get("/api/v1/inventory-items").expect(403);

    const jobs = await users.customer.get("/api/v1/work-orders").expect(200);
    expect(jobs.body.data.every((w: { assignments: unknown[] }) => w.assignments.length === 0)).toBe(true);

    const pdf = await users.customer
      .get(`/api/v1/work-orders/${ids.workOrder}/report.pdf`)
      .expect(200);
    expect(pdf.headers["content-type"]).toBe("application/pdf");
  });

  it("creates service requests as drafts for triage", async () => {
    const response = await users.customer
      .post("/api/v1/portal/service-requests")
      .send({ siteId: ids.site, title: "AC is noisy", description: "Loud rattle since Monday." })
      .expect(201);
    expect(response.body.data.status).toBe("DRAFT");

    await users.dispatcher.post(`/api/v1/work-orders/${response.body.data.id}/publish`).expect(200);
  });
});

describe("background jobs and reporting", () => {
  it("delivers notifications through the outbox", async () => {
    for (let i = 0; i < 5; i += 1) await processPendingOutboxEvents();

    const inbox = await users.technician.get("/api/v1/notifications").expect(200);
    expect(inbox.body.data.length).toBeGreaterThan(0);
    expect(await prisma.outboxEvent.count({ where: { status: "FAILED" } })).toBe(0);
  });

  it("alerts overdue work once", async () => {
    await users.dispatcher
      .post("/api/v1/work-orders")
      .send({
        siteId: ids.site,
        title: "Overdue job",
        scheduledStart: new Date(Date.now() - 7_200_000),
        scheduledEnd: new Date(Date.now() - 3_600_000),
      })
      .expect(201);

    expect((await runMonitoring()).overdue).toBe(1);
    expect((await runMonitoring()).overdue).toBe(0);
  });

  it("generates preventive maintenance once per cycle", async () => {
    await users.admin
      .post("/api/v1/maintenance-plans")
      .send({
        assetId: ids.asset,
        title: "Quarterly service",
        intervalDays: 90,
        nextDueAt: new Date(Date.now() + 86_400_000),
      })
      .expect(201);

    expect(await generateDueMaintenance()).toBe(1);
    expect(await generateDueMaintenance()).toBe(0);
  });

  it("serves dashboard, analytics, schedule and search", async () => {
    for (const url of [
      "/api/v1/dashboard/summary",
      "/api/v1/analytics",
      "/api/v1/search?search=AC",
      "/api/v1/sites",
      "/api/v1/assets?warranty=expiring",
      "/api/v1/organization",
      "/api/v1/users?includeInactive=true",
      "/api/v1/sla/policies",
      `/api/v1/schedule?from=2020-01-01&to=2030-01-01`,
      `/api/v1/schedule/route-plan?from=2020-01-01&to=2030-01-01&technicianId=${ids.technician}`,
    ]) {
      const response = await users.admin.get(url);
      expect(response.status, url).toBe(200);
    }
  });
});

describe("account lifecycle", () => {
  it("accepts an invitation once and supports password reset", async () => {
    const invite = await users.admin
      .post("/api/v1/invitations")
      .send({ email: "new.tech@a.test", role: "TECHNICIAN" })
      .expect(201);
    const token = new URL(invite.body.data.acceptUrl).searchParams.get("token");
    const accept = () =>
      request(app)
        .post("/api/v1/invitations/accept")
        .send({ token, name: "New Tech", password: PASSWORD });

    await accept().expect(201);
    await accept().expect(400);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: "new.tech@a.test" } });
    const reset = await users.admin.post(`/api/v1/users/${user.id}/password-reset`).expect(201);
    const resetToken = new URL(reset.body.data.resetUrl).searchParams.get("token");

    await request(app)
      .post("/api/v1/auth/reset-password")
      .send({ token: resetToken, password: "a-brand-new-password" })
      .expect(200);
    await request(app)
      .post("/api/v1/auth/login")
      .send({ email: user.email, password: "a-brand-new-password" })
      .expect(200);
  });

  it("deactivating a user ends their sessions", async () => {
    await users.admin
      .patch(`/api/v1/users/${ids.otherTechnician}`)
      .send({ status: "INACTIVE" })
      .expect(200);
    await users.otherTechnician.get("/api/v1/me").expect(401);
  });
});

describe("changing who does a job", () => {
  const visit = (day: number) => ({
    scheduledStart: `2030-03-${day}T09:00:00.000Z`,
    scheduledEnd: `2030-03-${day}T10:00:00.000Z`,
  });
  let url = "";
  let replacementId = "";
  let replacement: Agent;

  beforeAll(async () => {
    const created = await createUser("replacement@a.test", "TECHNICIAN", ids.org!);
    replacementId = created.user.id;
    replacement = created.agent;
  });

  const activeAssignment = async () =>
    prisma.assignment.findFirstOrThrow({
      where: { workOrderId: url.split("/").pop()!, unassignedAt: null },
    });

  async function assignedJob(title: string, day: number) {
    const created = await users.dispatcher
      .post("/api/v1/work-orders")
      .send({ siteId: ids.site, title })
      .expect(201);
    url = `/api/v1/work-orders/${created.body.data.id}`;
    await users.dispatcher
      .post(`${url}/assignments`)
      .send({ technicianId: ids.technician, ...visit(day) })
      .expect(201);

    return activeAssignment();
  }

  const messagesFor = async (userId: string) => {
    await processPendingOutboxEvents();
    const rows = await prisma.notification.findMany({ where: { userId } });
    return JSON.stringify(rows.map((row) => row.payload));
  };

  it("does not let an administrator act as the technician", async () => {
    await assignedJob("Admin cannot accept", 10);

    const detail = await users.admin.get(url).expect(200);
    expect(detail.body.data.availableActions).toEqual(
      expect.arrayContaining(["reassign", "unassign"])
    );
    expect(detail.body.data.availableActions).not.toContain("accept");
    await users.admin.post(`${url}/accept`).expect(403);
    await users.admin.patch(`${url}/status`).send({ nextStatus: "ACCEPTED" }).expect(403);
  });

  it("ignores the job being moved when checking availability", async () => {
    await assignedJob("Availability", 11);
    const query = `start=${visit(11).scheduledStart}&end=${visit(11).scheduledEnd}`;
    const stateOf = async (extra: string) => {
      const response = await users.dispatcher
        .get(`/api/v1/technicians/availability?${query}${extra}`)
        .expect(200);
      return response.body.data.find((t: { id: string }) => t.id === ids.technician);
    };
    const jobId = url.split("/").pop();

    expect((await stateOf("")).conflicts.map((c: { workOrderId: string }) => c.workOrderId)).toContain(jobId);
    expect(
      (await stateOf(`&excludeWorkOrderId=${jobId}`)).conflicts.map((c: { workOrderId: string }) => c.workOrderId)
    ).not.toContain(jobId);
  });

  it("removes a technician before acceptance and tells them", async () => {
    const assignment = await assignedJob("Assigned by mistake", 12);
    const target = `${url}/assignments/${assignment.id}`;

    await users.technician.delete(target).expect(403);
    await users.manager.delete(target).expect(403);
    await users.outsider.delete(target).expect(404);
    await users.dispatcher.delete(target).expect(200);
    await users.dispatcher.delete(target).expect(404);

    const detail = await users.dispatcher.get(url).expect(200);
    expect(detail.body.data.status).toBe("CREATED");
    expect(detail.body.data.availableActions).toContain("assign");
    expect(detail.body.data.scheduledStart).toBe(visit(12).scheduledStart);
    await users.technician.get(url).expect(404);
    expect(await messagesFor(ids.technician!)).toContain(
      "You are no longer assigned to: Assigned by mistake"
    );
  });

  it("refuses to remove or silently reschedule once accepted", async () => {
    const assignment = await assignedJob("Already accepted", 13);
    await users.technician.post(`${url}/accept`).expect(200);

    const detail = await users.dispatcher.get(url).expect(200);
    expect(detail.body.data.availableActions).not.toContain("reassign");
    expect(detail.body.data.availableActions).not.toContain("unassign");
    await users.dispatcher.delete(`${url}/assignments/${assignment.id}`).expect(409);
    await users.dispatcher
      .patch(`${url}/assignments/${assignment.id}`)
      .send({ technicianId: replacementId, ...visit(14), expectedStatus: "ASSIGNED" })
      .expect(409);
  });

  it("reassigns a job that is on hold", async () => {
    // A clean slate: an on-hold job blocks its technician for other visits.
    await prisma.assignment.updateMany({
      where: { unassignedAt: null },
      data: { unassignedAt: new Date(), status: "UNASSIGNED" },
    });
    const assignment = await assignedJob("Waiting for a part", 15);
    await users.technician.post(`${url}/accept`).expect(200);
    await users.technician.post(`${url}/start`).expect(200);
    const target = `${url}/assignments/${assignment.id}`;

    // Work in progress is still protected.
    await users.dispatcher.patch(target).send({ technicianId: replacementId }).expect(409);

    await users.technician.post(`${url}/pause`).send({ reason: "Part on order" }).expect(200);
    await users.dispatcher.patch(target).send({ technicianId: replacementId }).expect(200);

    const detail = await replacement.get(url).expect(200);
    expect(detail.body.data.status).toBe("ASSIGNED");
    expect(detail.body.data.holdReason).toBeNull();
    expect(detail.body.data.availableActions).toContain("accept");
    expect(await messagesFor(ids.technician!)).toContain(
      "You are no longer assigned to: Waiting for a part"
    );
    await replacement.post(`${url}/accept`).expect(200);
  });
});

describe("technician directory", () => {
  const range = "start=2031-05-05T09:00:00.000Z&end=2031-05-05T10:00:00.000Z";
  const get = (extra = "") => users.dispatcher.get(`/api/v1/technicians/directory?${range}${extra}`);
  const names = (body: { data: { name: string }[] }) => body.data.map((t) => t.name);
  let teamId = "";

  beforeAll(async () => {
    const team = await prisma.team.create({ data: { organizationId: ids.org!, name: "North" } });
    teamId = team.id;

    for (let i = 1; i <= 25; i += 1) {
      const name = `Dir Tech ${String(i).padStart(2, "0")}`;
      await prisma.user.create({
        data: {
          name,
          email: `dir.tech.${i}@directory.test`,
          passwordHash: "unused",
          memberships: {
            create: { organizationId: ids.org!, role: "TECHNICIAN", teamId: i <= 3 ? teamId : null },
          },
          technicianProfile: {
            create: { skills: i <= 2 ? ["Plumbing", "HVAC"] : i <= 5 ? ["HVAC"] : [] },
          },
        },
      });
    }
  });

  it("pages on the server and keeps counts consistent", async () => {
    const first = await get("&search=dir.tech&sort=name").expect(200);
    expect(first.body.data).toHaveLength(20);
    expect(first.body.pagination).toEqual({ page: 1, pageSize: 20, total: 25, totalPages: 2 });
    expect(first.body.summary.AVAILABLE).toBe(25);

    const last = await get("&search=dir.tech&sort=name&page=9").expect(200);
    expect(last.body.pagination.page).toBe(2);
    expect(names(last.body)).toEqual(
      ["21", "22", "23", "24", "25"].map((n) => `Dir Tech ${n}`)
    );
  });

  it("combines search, skill, team and status filters", async () => {
    expect((await get("&search=plumb").expect(200)).body.pagination.total).toBe(2);
    expect((await get("&skills=hvac,plumbing").expect(200)).body.pagination.total).toBe(2);
    const inTeam = await get(`&teamId=${teamId}&skills=HVAC&noConflicts=true`).expect(200);
    expect(inTeam.body.pagination.total).toBe(3);

    const busy = await get(`&teamId=${teamId}&status=BUSY`).expect(200);
    expect(busy.body.pagination.total).toBe(0);
    // Summary ignores the status filter so it can still be switched.
    expect(busy.body.summary.AVAILABLE).toBe(3);
  });

  it("ranks by the skills a job needs", async () => {
    const response = await get("&search=dir.tech&requiredSkills=Plumbing&sort=skills").expect(200);
    expect(names(response.body).slice(0, 2)).toEqual(["Dir Tech 01", "Dir Tech 02"]);
  });

  it("agrees with the existing availability calculation", async () => {
    const all = await users.dispatcher.get(`/api/v1/technicians/availability?${range}`).expect(200);
    const directory = await get("&pageSize=100").expect(200);
    const state = (list: { id: string; availability: string }[]) =>
      Object.fromEntries(list.map((t) => [t.id, t.availability]));

    expect(state(directory.body.data)).toEqual(state(all.body.data));
    expect(all.body.data[0]).not.toHaveProperty("assignments");
  });

  it("is limited to the office of the same organization", async () => {
    await users.technician.get(`/api/v1/technicians/directory?${range}`).expect(403);
    const other = await users.outsider.get(`/api/v1/technicians/directory?${range}`).expect(200);
    expect(other.body.pagination.total).toBe(0);
    await get("&pageSize=1000").expect(400);
  });
});

describe("route plan", () => {
  const day = "from=2032-04-04T00:00:00.000Z&to=2032-04-05T00:00:00.000Z";
  let technicianId = "";
  let agent: Agent;

  const plan = async (extra = "") =>
    (await users.dispatcher.get(`/api/v1/schedule/route-plan?${day}&technicianId=${technicianId}${extra}`).expect(200))
      .body.data;

  async function visit(title: string, hour: number, latitude: number | null, longitude: number | null) {
    const { customerId } = await prisma.site.findUniqueOrThrow({ where: { id: ids.site! } });
    const site = await prisma.site.create({
      data: { customerId, name: `${title} site`, address: "1 Road", city: "Kochi", country: "India", latitude, longitude },
    });
    const created = await users.dispatcher.post("/api/v1/work-orders").send({ siteId: site.id, title }).expect(201);
    await users.dispatcher
      .post(`/api/v1/work-orders/${created.body.data.id}/assignments`)
      .send({ technicianId, scheduledStart: `2032-04-04T${hour}:00:00.000Z`, scheduledEnd: `2032-04-04T${hour}:45:00.000Z` })
      .expect(201);
  }

  beforeAll(async () => {
    const created = await createUser("router@a.test", "TECHNICIAN", ids.org!);
    technicianId = created.user.id;
    agent = created.agent;
  });

  it("reports an empty day and rejects people who are not technicians", async () => {
    expect((await plan()).status).toBe("no-visits");
    await users.dispatcher
      .get(`/api/v1/schedule/route-plan?${day}&technicianId=${ids.manager}`)
      .expect(404);
    await users.outsider
      .get(`/api/v1/schedule/route-plan?${day}&technicianId=${technicianId}`)
      .expect(404);
  });

  it("refuses to plan without a base but still lists the visits", async () => {
    // The far site is booked first, so a purely shortest order would be wrong.
    await visit("Far first", 10, 10, 76.9);
    await visit("Near later", 12, 10, 76.1);
    await visit("No coordinates", 14, null, null);

    const result = await plan();
    expect(result.status).toBe("missing-base");
    expect(result.source).toBeNull();
    expect(result.totalKm).toBeNull();
    expect(result.stops.map((s: { title: string }) => s.title)).toEqual(["Far first", "Near later"]);
    expect(result.unlocated).toMatchObject([{ title: "No coordinates", problem: "missing" }]);
    expect(result.unlocated[0].siteId).toBeDefined();
  });

  it("keeps appointment order and says a shorter one exists", async () => {
    await prisma.technicianProfile.upsert({
      where: { userId: technicianId },
      create: { userId: technicianId, baseLatitude: 10, baseLongitude: 76 },
      update: { baseLatitude: 10, baseLongitude: 76 },
    });

    const result = await plan();
    expect(result).toMatchObject({
      status: "ok",
      source: "straight-line",
      fallbackReason: "not-configured",
      totalMinutes: null,
      orderLimitedByAppointments: true,
    });
    expect(result.stops.map((s: { title: string }) => s.title)).toEqual(["Far first", "Near later"]);
    expect(result.stops[0]).toMatchObject({ customerName: "Acme", priority: "MEDIUM" });

    // The technician sees their own route without naming themselves.
    const own = await agent.get(`/api/v1/schedule/route-plan?${day}`).expect(200);
    expect(own.body.data.stops).toHaveLength(2);
  });
});

describe("checklist numeric limits", () => {
  let base = "";
  const add = (body: object) =>
    users.manager.post(`${base}/items`).send({ question: "Reading", ...body });

  beforeAll(async () => {
    const created = await users.manager
      .post("/api/v1/checklist-templates")
      .send({ templateCode: "LIMITS", name: "Limit rules" })
      .expect(201);
    base = `/api/v1/checklist-templates/${created.body.data.id}`;
  });

  it("accepts limits only on number questions, in order", async () => {
    await add({ responseType: "NUMBER" }).expect(201);
    await add({ responseType: "NUMBER", minValue: -5 }).expect(201);
    await add({ responseType: "NUMBER", maxValue: 0 }).expect(201);
    await add({ responseType: "NUMBER", minValue: 4, maxValue: 4 }).expect(201);
    await add({ responseType: "NUMBER", minValue: 5, maxValue: 4 }).expect(400);
    await add({ responseType: "NUMBER", minValue: "5" }).expect(400);
    await add({ responseType: "TEXT", minValue: 1 }).expect(400);
    await add({ responseType: "PHOTO", maxValue: 0 }).expect(400);
    await add({ responseType: "YES_NO", minValue: null, maxValue: null }).expect(201);
  });

  it("applies the same rules to partial updates", async () => {
    const created = await add({ responseType: "NUMBER", minValue: 1, maxValue: 10 }).expect(201);
    const url = `${base}/items/${created.body.data.id}`;

    await users.manager.patch(url).send({ minValue: 11 }).expect(400);
    const kept = await users.manager.patch(url).send({ question: "Pressure" }).expect(200);
    expect(kept.body.data).toMatchObject({ minValue: 1, maxValue: 10 });

    await users.manager.patch(url).send({ responseType: "TEXT", minValue: 2 }).expect(400);
    const text = await users.manager.patch(url).send({ responseType: "TEXT" }).expect(200);
    expect(text.body.data).toMatchObject({ minValue: null, maxValue: null });
    await users.manager.patch(url).send({ maxValue: 3 }).expect(400);

    // Stale limits are not restored when it becomes a number again.
    await prisma.checklistItem.update({ where: { id: created.body.data.id }, data: { minValue: 99 } });
    const again = await users.manager.patch(url).send({ responseType: "NUMBER" }).expect(200);
    expect(again.body.data).toMatchObject({ minValue: null, maxValue: null });
  });
});
