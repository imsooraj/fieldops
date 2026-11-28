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
