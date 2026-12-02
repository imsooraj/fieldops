import http from "node:http";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";

import app from "../../src/app.js";
import { prisma } from "../../src/config/database.js";
import { setMailer, type Email } from "../../src/services/email.service.js";
import { sendPushForNotification } from "../../src/services/push.service.js";
import { planVisits } from "../../src/services/routing.service.js";
import { hashPassword } from "../../src/utils/password.js";

const PASSWORD = "integration-test-password";
// Stands in for the browser vendors' push services.
const send = vi.hoisted(() => vi.fn());
vi.mock("web-push", async (importOriginal) => ({
  ...(await importOriginal<typeof import("web-push")>()),
  sendNotification: send,
}));
const sent: Email[] = [];
let admin: ReturnType<typeof request.agent>;
let userId = "";

const mailer = {
  sendMail: async (message: unknown) => {
    sent.push(message as Email);
    return {} as never;
  },
};

const linkIn = (email: Email) => /(https?:\/\/\S+token=[A-Za-z0-9_-]+)/.exec(email.text)![1]!;
const tokenIn = (email: Email) => new URL(linkIn(email)).searchParams.get("token")!;

beforeAll(async () => {
  const org = await prisma.organization.create({ data: { name: "Mail <Org>" } });
  const user = await prisma.user.create({
    data: {
      email: "mail-admin@integrations.test",
      name: "Mail Admin",
      passwordHash: await hashPassword(PASSWORD),
      memberships: { create: { organizationId: org.id, role: "ADMIN" } },
    },
  });
  userId = user.id;
  admin = request.agent(app);
  await admin.post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD }).expect(200);
  setMailer(mailer);
});

afterAll(async () => {
  setMailer(null);
  await prisma.$disconnect();
});

describe("email delivery", () => {
  it("emails an invitation and keeps the link out of the response", async () => {
    sent.length = 0;
    const response = await admin
      .post("/api/v1/invitations")
      .send({ email: "new.tech@integrations.test", role: "TECHNICIAN" })
      .expect(201);

    expect(response.body.data).toMatchObject({ emailSent: true, acceptUrl: null });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("new.tech@integrations.test");
    expect(sent[0]!.html).toContain("Mail &lt;Org&gt;");
    expect(sent[0]!.html).not.toContain("Mail <Org>");
    await request(app).get(`/api/v1/invitations/accept/${tokenIn(sent[0]!)}`).expect(200);
  });

  it("reports a delivery failure without losing the invitation", async () => {
    setMailer({ sendMail: async () => Promise.reject(new Error("SMTP down")) });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await admin
      .post("/api/v1/invitations")
      .send({ email: "unlucky@integrations.test", role: "TECHNICIAN" })
      .expect(201);

    expect(response.body.data.emailSent).toBe(false);
    expect(JSON.stringify(log.mock.calls)).not.toContain("token=");
    log.mockRestore();
    setMailer(mailer);
  });

  it("answers forgot-password identically for known and unknown addresses", async () => {
    sent.length = 0;
    const known = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: " Mail-Admin@Integrations.test " })
      .expect(202);
    const unknown = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: "nobody@integrations.test" })
      .expect(202);

    expect(known.body).toEqual(unknown.body);
    await vi.waitFor(() => expect(sent).toHaveLength(1));

    // A second request inside the cooldown sends nothing more.
    await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: "mail-admin@integrations.test" })
      .expect(202);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(sent).toHaveLength(1);
  });

  it("resets the password once and drops push subscriptions", async () => {
    await prisma.pushSubscription.create({
      data: { userId, endpoint: "https://fcm.googleapis.com/x/reset", p256dh: "p", auth: "a" },
    });
    const token = tokenIn(sent[0]!);
    const password = "a-brand-new-password";

    await request(app).post("/api/v1/auth/reset-password").send({ token, password }).expect(200);
    await request(app).post("/api/v1/auth/reset-password").send({ token, password }).expect(400);
    expect(await prisma.pushSubscription.count({ where: { userId } })).toBe(0);

    admin = request.agent(app);
    await admin
      .post("/api/v1/auth/login")
      .send({ email: "mail-admin@integrations.test", password })
      .expect(200);
  });
});

describe("web push", () => {
  const keys = { p256dh: "p".repeat(87), auth: "a".repeat(22) };
  const endpoint = "https://fcm.googleapis.com/fcm/send/device-1";

  it("accepts browser push services only", async () => {
    for (const bad of [
      "http://fcm.googleapis.com/x",
      "https://localhost/x",
      "https://169.254.169.254/latest",
      "https://fcm.googleapis.com.attacker.example/x",
    ]) {
      await admin.put("/api/v1/notifications/push/subscription").send({ endpoint: bad, keys }).expect(400);
    }

    await admin.put("/api/v1/notifications/push/subscription").send({ endpoint, keys }).expect(200);
    expect(await prisma.pushSubscription.count({ where: { userId } })).toBe(1);
    await request(app).get("/api/v1/notifications/push").expect(401);
  });

  it("sends to the user's devices and forgets expired ones", async () => {
    const pair = generateVAPIDKeys();
    vi.stubEnv("VAPID_PUBLIC_KEY", pair.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", pair.privateKey);
    const notification = await prisma.notification.create({
      data: { userId, type: "TEST", payload: { message: "Job assigned", workOrderId: "wo-1" } },
    });
    send.mockResolvedValue({});

    expect(await sendPushForNotification(notification.id)).toBe(1);
    expect(JSON.parse(String(send.mock.calls[0]![1]))).toMatchObject({
      body: "Job assigned",
      url: "/app/work-orders/wo-1",
    });

    send.mockRejectedValue(Object.assign(new Error("gone"), { statusCode: 410 }));
    expect(await sendPushForNotification(notification.id)).toBe(0);
    expect(await prisma.pushSubscription.count({ where: { userId } })).toBe(0);

    vi.unstubAllEnvs();
  });
});

describe("road routing", () => {
  // Three points on a line; the middle one is listed last.
  const base = { latitude: 10, longitude: 76 };
  const stops = [
    { id: "far", latitude: 10, longitude: 76.2 },
    { id: "near", latitude: 10, longitude: 76.1 },
  ];
  let server: http.Server;
  let url = "";
  let fail = false;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const { pathname } = new URL(req.url!, "http://localhost");
      const points = pathname.split("/").pop()!.split(";").map((p) => Number(p.split(",")[0]));
      res.setHeader("Content-Type", "application/json");

      if (fail) {
        res.statusCode = 500;
        res.end("{}");
        return;
      }

      const metres = (a: number, b: number) => Math.round(Math.abs(a - b) * 100_000);
      const legs = points.slice(1).map((p, i) => ({
        distance: metres(points[i]!, p),
        duration: metres(points[i]!, p) / 10,
      }));
      res.end(
        JSON.stringify(
          pathname.startsWith("/table")
            ? { code: "Ok", durations: points.map((a) => points.map((b) => metres(a, b) / 10)) }
            : {
                code: "Ok",
                routes: [
                  {
                    distance: legs.reduce((sum, leg) => sum + leg.distance, 0),
                    duration: legs.reduce((sum, leg) => sum + leg.duration, 0),
                    legs,
                    geometry: { coordinates: points.map((p) => [p, 10]) },
                  },
                ],
              }
        )
      );
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `http://localhost:${(server.address() as { port: number }).port}`;
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    server.close();
  });

  it("orders visits by driving time and reports road legs", async () => {
    vi.stubEnv("ROUTING_URL", url);
    const plan = await planVisits(stops, base);

    expect(plan.source).toBe("road");
    expect(plan.stops.map((s) => s.id)).toEqual(["near", "far"]);
    expect(plan.stops.map((s) => s.legKm)).toEqual([10, 10]);
    expect(plan.totalKm).toBe(20);
    expect(plan.totalMinutes).toBe(33);
    expect(plan.geometry?.[0]).toEqual([10, 76]);
  });

  it("starts at the first visit when there is no base", async () => {
    vi.stubEnv("ROUTING_URL", url);
    const plan = await planVisits(stops);

    expect(plan.stops.map((s) => [s.id, s.legKm])).toEqual([["far", 0], ["near", 10]]);
  });

  it("never reorders appointments to save distance", async () => {
    vi.stubEnv("ROUTING_URL", url);
    // "far" is booked before "near".
    const plan = await planVisits(stops, base, (a, b) => a.id === "far" && b.id === "near");

    expect(plan.source).toBe("road");
    expect(plan.stops.map((s) => s.id)).toEqual(["far", "near"]);
    expect(plan.orderLimitedByAppointments).toBe(true);
  });

  it("names the reason when no road exists or the server is slow", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const answer = vi.spyOn(globalThis, "fetch");
    vi.stubEnv("ROUTING_URL", url);

    answer.mockResolvedValueOnce(
      Response.json({ code: "Ok", durations: [[0, 5, null], [5, 0, null], [null, null, 0]] })
    );
    const cut = await planVisits(stops, base);
    expect(cut.fallbackReason).toBe("no-route");
    expect(cut.unreachable.map((s) => s.id)).toEqual(["near"]);

    answer.mockResolvedValueOnce(Response.json({ code: "NoRoute" }, { status: 400 }));
    expect((await planVisits(stops, base)).fallbackReason).toBe("no-route");

    answer.mockRejectedValueOnce(Object.assign(new Error("slow"), { name: "TimeoutError" }));
    expect((await planVisits(stops, base)).fallbackReason).toBe("timeout");

    answer.mockResolvedValueOnce(new Response("<html>"));
    expect((await planVisits(stops, base)).fallbackReason).toBe("invalid-response");

    answer.mockRestore();
    log.mockRestore();
  });

  it("falls back to straight lines when the server fails", async () => {
    vi.stubEnv("ROUTING_URL", url);
    fail = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const plan = await planVisits(stops, base);

    expect(plan.source).toBe("straight-line");
    expect(plan.fallbackReason).toBe("unavailable");
    expect(plan.geometry).toBeNull();
    expect(plan.stops.map((s) => s.id)).toEqual(["near", "far"]);
    log.mockRestore();
    fail = false;
  });
});
