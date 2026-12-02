/*
 * Idempotent demo data. Existing records are never modified or deleted.
 * Work orders are driven through the real services so audit history, SLA
 * timestamps and the inventory ledger are consistent.
 *
 *   npm run seed
 */
import { prisma } from "../config/database.js";
import { ROLES, type Role } from "../constants/roles.js";
import { WorkOrderPriority, type ChecklistResponseType } from "../generated/prisma/client.js";
import { hashPassword } from "../utils/password.js";
import { createInventoryItem, consumeStock, receiveStock } from "../services/inventory.service.js";
import { startInspection, saveInspectionResult, submitInspection } from "../services/inspections.service.js";
import { createReview } from "../services/reviews.service.js";
import { createServiceReport } from "../services/service-reports.service.js";
import { assignWorkOrder } from "../services/work-order-assignments.service.js";
import { closeWorkOrder, createWorkOrder, updateWorkOrderStatus } from "../services/work-orders.service.js";

const DAY = 86_400_000;
const daysFromNow = (days: number, hour = 10) => {
  const date = new Date(Date.now() + days * DAY);
  date.setHours(hour, 0, 0, 0);
  return date;
};

type Stage =
  | "DRAFT" | "CREATED" | "ASSIGNED" | "ACCEPTED" | "IN_PROGRESS" | "ON_HOLD"
  | "COMPLETED" | "SUBMITTED" | "REWORK" | "APPROVED" | "CLOSED" | "CANCELLED";

async function main(): Promise<void> {
  const password = process.env.FIELDOPS_TEST_PASSWORD;

  if (!password || password.length < 12) {
    throw new Error("Set FIELDOPS_TEST_PASSWORD (at least 12 characters) in .env first");
  }

  const organization =
    (await prisma.organization.findFirst({ orderBy: { createdAt: "asc" } })) ??
    (await prisma.organization.create({ data: { name: "SimpliField Demo Organization" } }));
  const organizationId = organization.id;
  const passwordHash = await hashPassword(password);

  // ---------------- Users ----------------
  async function ensureUser(email: string, name: string, role: Role, customerId?: string) {
    const user = await prisma.user.upsert({
      where: { email },
      create: { email, name, passwordHash },
      update: {},
    });
    await prisma.membership.upsert({
      where: { userId_organizationId: { userId: user.id, organizationId } },
      create: { userId: user.id, organizationId, role, customerId: customerId ?? null },
      update: {},
    });
    return user;
  }

  const admin = await ensureUser("admin@fieldops.local", "SimpliField Admin", ROLES.ADMIN);
  const dispatcher = await ensureUser("dispatcher@fieldops.local", "SimpliField Dispatcher", ROLES.DISPATCHER);
  const manager = await ensureUser("manager@fieldops.local", "SimpliField Manager", ROLES.MANAGER);
  const demoTechnician = await ensureUser("technician@fieldops.local", "SimpliField Technician", ROLES.TECHNICIAN);
  const priya = await ensureUser("priya.nair@fieldops.local", "Priya Nair", ROLES.TECHNICIAN);
  const arjun = await ensureUser("arjun.menon@fieldops.local", "Arjun Menon", ROLES.TECHNICIAN);
  const fatima = await ensureUser("fatima.ali@fieldops.local", "Fatima Ali", ROLES.TECHNICIAN);

  const team =
    (await prisma.team.findFirst({ where: { organizationId, name: "Kochi Field Team" } })) ??
    (await prisma.team.create({ data: { organizationId, name: "Kochi Field Team" } }));

  const profiles = [
    { user: demoTechnician, skills: ["HVAC", "Electrical"], lat: 9.9816, lng: 76.2999 },
    { user: priya, skills: ["HVAC", "Refrigeration"], lat: 10.0159, lng: 76.3419 },
    { user: arjun, skills: ["Electrical", "Fire Safety"], lat: 9.9312, lng: 76.2673 },
    { user: fatima, skills: ["Plumbing", "HVAC"], lat: 10.0261, lng: 76.3125 },
  ];

  for (const { user, skills, lat, lng } of profiles) {
    await prisma.technicianProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, skills, baseLatitude: lat, baseLongitude: lng, phone: "+91 90000 00000" },
      update: {},
    });
    await prisma.membership.updateMany({
      where: { userId: user.id, organizationId, teamId: null },
      data: { teamId: team.id },
    });
  }

  // ---------------- Customers, sites, assets ----------------
  const customers = [
    {
      name: "Lakeside Hotels", email: "ops@lakeside.example", phone: "+91 484 000 1100",
      contact: "Meera Thomas",
      sites: [
        { name: "Lakeside Marine Drive", address: "12 Marine Drive", city: "Kochi", lat: 9.9774, lng: 76.2755 },
        { name: "Lakeside Kumarakom", address: "4 Backwater Road", city: "Kottayam", lat: 9.6175, lng: 76.4301 },
      ],
    },
    {
      name: "Greenfield Hospital", email: "facilities@greenfield.example", phone: "+91 484 000 2200",
      contact: "Dr. Rahul Varma",
      sites: [{ name: "Greenfield Main Block", address: "88 NH Bypass", city: "Kochi", lat: 9.9937, lng: 76.3115 }],
    },
    {
      name: "Techpark Estates", email: "support@techpark.example", phone: "+91 484 000 3300",
      contact: "Sana Iqbal",
      sites: [
        { name: "Infopark Tower A", address: "Infopark Phase 1", city: "Kakkanad", lat: 10.0104, lng: 76.3636 },
        { name: "Infopark Tower B", address: "Infopark Phase 2", city: "Kakkanad", lat: 10.0085, lng: 76.3693 },
      ],
    },
  ];

  const assetTemplates = [
    { name: "Rooftop AC Unit", type: "HVAC", manufacturer: "Daikin", model: "RXQ-12" },
    { name: "Main Distribution Panel", type: "Electrical", manufacturer: "Schneider", model: "PrismaSet" },
    { name: "Booster Pump", type: "Plumbing", manufacturer: "Grundfos", model: "CM5" },
  ];
  const sites: { id: string; customerId: string; assetIds: string[] }[] = [];
  let assetNumber = 0;

  for (const data of customers) {
    const customer =
      (await prisma.customer.findFirst({ where: { organizationId, name: data.name } })) ??
      (await prisma.customer.create({
        data: {
          organizationId, name: data.name, email: data.email, phone: data.phone,
          contacts: { create: { name: data.contact, email: data.email, title: "Facilities lead", isPrimary: true } },
        },
      }));

    for (const item of data.sites) {
      const site =
        (await prisma.site.findFirst({ where: { customerId: customer.id, name: item.name } })) ??
        (await prisma.site.create({
          data: {
            customerId: customer.id, name: item.name, address: item.address, city: item.city,
            state: "Kerala", country: "India", latitude: item.lat, longitude: item.lng,
            accessInstructions: "Report to security reception and collect a visitor badge.",
          },
        }));
      const assetIds: string[] = [];

      for (const template of assetTemplates.slice(0, 2 + (sites.length % 2))) {
        assetNumber += 1;
        const serialNumber = `FO-${String(assetNumber).padStart(4, "0")}`;
        const asset =
          (await prisma.asset.findFirst({ where: { siteId: site.id, serialNumber } })) ??
          (await prisma.asset.create({
            data: {
              ...template, siteId: site.id, serialNumber,
              installedAt: daysFromNow(-700 + assetNumber * 20),
              warrantyProvider: template.manufacturer,
              // A spread of expired, expiring and healthy warranties.
              warrantyExpiresAt: daysFromNow(-60 + assetNumber * 35),
            },
          }));
        assetIds.push(asset.id);
      }

      sites.push({ id: site.id, customerId: customer.id, assetIds });
    }
  }

  const portalUser = await ensureUser(
    "customer@fieldops.local", "Meera Thomas", ROLES.CUSTOMER, sites[0]!.customerId
  );

  // ---------------- SLA policies ----------------
  const targets: Record<WorkOrderPriority, [number, number]> = {
    URGENT: [30, 240], HIGH: [120, 480], MEDIUM: [480, 2880], LOW: [1440, 7200],
  };

  for (const priority of Object.values(WorkOrderPriority)) {
    await prisma.sLAPolicy.upsert({
      where: { organizationId_priority: { organizationId, priority } },
      create: {
        organizationId, priority,
        responseTargetMinutes: targets[priority][0],
        resolutionTargetMinutes: targets[priority][1],
      },
      update: {},
    });
  }

  // ---------------- Checklist templates ----------------
  type Item = [string, ChecklistResponseType, boolean, boolean, number?, number?];
  async function ensureTemplate(templateCode: string, name: string, items: Item[]) {
    const existing = await prisma.checklistTemplate.findFirst({
      where: { organizationId, templateCode },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
    if (existing) return existing;

    return prisma.checklistTemplate.create({
      data: {
        organizationId, createdById: admin.id, templateCode, name, status: "PUBLISHED",
        items: {
          create: items.map(([question, responseType, isRequired, isSafetyCritical, minValue, maxValue], i) => ({
            question, responseType, isRequired, isSafetyCritical, sortOrder: i, minValue, maxValue,
          })),
        },
      },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
  }

  const hvac = await ensureTemplate("HVAC-PM", "HVAC preventive maintenance", [
    ["Power isolated before opening the unit", "YES_NO", true, true],
    ["Refrigerant leak test", "PASS_FAIL", true, true],
    ["Supply air temperature (°C)", "NUMBER", true, false, 5, 30],
    ["Filter condition and action taken", "TEXT", true, false],
    ["Photo of the serviced unit", "PHOTO", false, false],
  ]);
  await ensureTemplate("ELEC-SAFETY", "Electrical safety inspection", [
    ["Panel earthing verified", "PASS_FAIL", true, true],
    ["Thermal hotspots present", "YES_NO", true, false],
    ["Insulation resistance (MΩ)", "NUMBER", true, false, 0, 1000],
    ["Observations", "TEXT", false, false],
  ]);

  // ---------------- Inventory ----------------
  const stock: [string, string, string, number, number][] = [
    ["FLT-2420", "Air filter 24x20", "pcs", 40, 10],
    ["REF-R32", "Refrigerant R32", "kg", 25, 8],
    ["BRK-32A", "Circuit breaker 32A", "pcs", 18, 5],
    ["CAP-45UF", "Run capacitor 45uF", "pcs", 4, 6],
    ["PMP-SEAL", "Pump seal kit", "set", 7, 3],
    ["CBL-4SQ", "Copper cable 4 sq mm", "m", 200, 50],
    ["BLT-A42", "V-belt A42", "pcs", 12, 4],
    ["GSK-050", "Gasket 50mm", "pcs", 60, 20],
  ];
  const itemIds = new Map<string, string>();

  for (const [sku, name, unit, quantity, lowStockAt] of stock) {
    let item = await prisma.inventoryItem.findFirst({ where: { organizationId, sku } });

    if (!item) {
      item = await createInventoryItem({
        organizationId, actorId: admin.id, data: { sku, name, unit, lowStockAt },
      });
      await receiveStock({
        inventoryItemId: item.id, organizationId, actorId: admin.id,
        data: { quantity, unitCost: 250, notes: "Opening stock" },
      });
    }

    itemIds.set(sku, item.id);
  }

  // ---------------- Work orders ----------------
  async function seedWorkOrder(spec: {
    title: string;
    stage: Stage;
    priority: WorkOrderPriority;
    site: number;
    technician?: string;
    day: number;
    hour?: number;
    ageDays?: number;
    skills?: string[];
    requestedById?: string;
  }) {
    const site = sites[spec.site]!;
    if (await prisma.workOrder.findFirst({ where: { title: spec.title, siteId: site.id } })) return;

    const start = daysFromNow(spec.day, spec.hour ?? 10);
    const end = new Date(start.getTime() + 2 * 3_600_000);
    const workOrder = await createWorkOrder({
      organizationId,
      actorId: dispatcher.id,
      requestedById: spec.requestedById,
      input: {
        siteId: site.id,
        assetId: site.assetIds[0],
        title: spec.title,
        description: `${spec.title}. Follow the site access instructions and record findings.`,
        priority: spec.priority,
        scheduledStart: start,
        scheduledEnd: end,
        requiredSkills: spec.skills ?? [],
        asDraft: spec.stage === "DRAFT",
      },
    });
    const id = workOrder.id;

    const finish = async () => {
      if (spec.ageDays) {
        await prisma.workOrder.update({
          where: { id },
          data: { createdAt: new Date(Date.now() - spec.ageDays * DAY) },
        });
      }
    };

    if (spec.stage === "DRAFT" || spec.stage === "CREATED") return finish();

    if (spec.stage === "CANCELLED") {
      await updateWorkOrderStatus({
        workOrderId: id, organizationId, actorId: dispatcher.id, role: ROLES.DISPATCHER,
        nextStatus: "CANCELLED", reason: "Customer postponed the visit",
      });
      return finish();
    }

    const technicianId = spec.technician!;
    await assignWorkOrder({
      workOrderId: id, organizationId, actorId: dispatcher.id, technicianId,
      scheduledStart: start, scheduledEnd: end,
    });
    if (spec.stage === "ASSIGNED") return finish();

    const move = (nextStatus: "ACCEPTED" | "IN_PROGRESS" | "ON_HOLD" | "COMPLETED", reason?: string) =>
      updateWorkOrderStatus({
        workOrderId: id, organizationId, actorId: technicianId, role: ROLES.TECHNICIAN, nextStatus, reason,
      });

    await move("ACCEPTED");
    if (spec.stage === "ACCEPTED") return finish();
    await move("IN_PROGRESS");
    if (spec.stage === "IN_PROGRESS") return finish();
    if (spec.stage === "ON_HOLD") {
      await move("ON_HOLD", "Waiting for a replacement part");
      return finish();
    }

    const actor = { workOrderId: id, organizationId, technicianId };
    const inspection = await startInspection({ ...actor, input: { templateId: hvac.id } });
    const answers: unknown[] = [true, "PASS", 14, "Filter replaced; coils cleaned."];

    for (const [index, response] of answers.entries()) {
      await saveInspectionResult({
        ...actor, inspectionId: inspection.id, itemId: hvac.items[index]!.id, input: { response },
      });
    }

    await submitInspection({ ...actor, inspectionId: inspection.id });
    await consumeStock({
      inventoryItemId: itemIds.get("FLT-2420")!, organizationId, actorId: technicianId,
      role: ROLES.TECHNICIAN, data: { workOrderId: id, quantity: 2 },
    });
    await move("COMPLETED");
    if (spec.stage === "COMPLETED") return finish();

    await prisma.$transaction((tx) =>
      createServiceReport(tx, {
        ...actor,
        role: ROLES.TECHNICIAN,
        report: {
          notes: "Serviced the unit, replaced filters and verified cooling performance.",
          diagnosis: "Airflow restricted by clogged filters.",
          correctiveAction: "Replaced filters and cleaned the evaporator coil.",
        },
      })
    );
    if (spec.stage === "SUBMITTED") return finish();

    await createReview({
      workOrderId: id, organizationId, reviewerId: manager.id, role: ROLES.MANAGER,
      decision: spec.stage === "REWORK" ? "REWORK" : "APPROVED",
      comments: spec.stage === "REWORK" ? "Add the measured supply air temperature photo." : "Good work.",
    });
    if (spec.stage === "CLOSED") {
      await closeWorkOrder({ workOrderId: id, organizationId, actorId: manager.id, role: ROLES.MANAGER });
    }
    return finish();
  }

  // Finished work first: an in-progress job blocks further scheduling.
  await seedWorkOrder({ title: "Quarterly AC service - lobby", stage: "CLOSED", priority: "MEDIUM", site: 0, technician: priya.id, day: -42, ageDays: 44 });
  await seedWorkOrder({ title: "Chiller performance check", stage: "CLOSED", priority: "HIGH", site: 2, technician: arjun.id, day: -30, ageDays: 31 });
  await seedWorkOrder({ title: "Server room cooling repair", stage: "CLOSED", priority: "URGENT", site: 3, technician: fatima.id, day: -21, ageDays: 21 });
  await seedWorkOrder({ title: "Kitchen exhaust maintenance", stage: "APPROVED", priority: "MEDIUM", site: 1, technician: priya.id, day: -9, ageDays: 11 });
  await seedWorkOrder({ title: "Theatre AHU servicing", stage: "SUBMITTED", priority: "HIGH", site: 2, technician: arjun.id, day: -3, ageDays: 4, skills: ["HVAC"] });
  await seedWorkOrder({ title: "Banquet hall AC noise", stage: "SUBMITTED", priority: "MEDIUM", site: 0, technician: priya.id, day: -2, ageDays: 3 });
  await seedWorkOrder({ title: "Reception split unit leak", stage: "REWORK", priority: "MEDIUM", site: 4, technician: fatima.id, day: -4, ageDays: 6 });
  await seedWorkOrder({ title: "Pump room inspection", stage: "COMPLETED", priority: "LOW", site: 3, technician: demoTechnician.id, day: -1, ageDays: 5 });
  await seedWorkOrder({ title: "Emergency breaker replacement", stage: "ON_HOLD", priority: "URGENT", site: 2, technician: arjun.id, day: 0, hour: 9, ageDays: 1, skills: ["Electrical"] });
  await seedWorkOrder({ title: "Tower B fan coil service", stage: "ASSIGNED", priority: "HIGH", site: 4, technician: priya.id, day: 1, skills: ["HVAC"] });
  await seedWorkOrder({ title: "Booster pump vibration", stage: "ACCEPTED", priority: "MEDIUM", site: 1, technician: fatima.id, day: 2, skills: ["Plumbing"] });
  await seedWorkOrder({ title: "Marine Drive AC annual service", stage: "ASSIGNED", priority: "MEDIUM", site: 0, technician: priya.id, day: 3 });
  await seedWorkOrder({ title: "Server room AC fault", stage: "IN_PROGRESS", priority: "HIGH", site: 3, technician: priya.id, day: 0, hour: 14 });
  await seedWorkOrder({ title: "Fire panel quarterly test", stage: "CREATED", priority: "MEDIUM", site: 2, day: 4, skills: ["Fire Safety"] });
  await seedWorkOrder({ title: "Water pressure complaint", stage: "CREATED", priority: "HIGH", site: 1, day: -2, ageDays: 5, skills: ["Plumbing"] });
  await seedWorkOrder({ title: "Lobby lighting circuit trip", stage: "CANCELLED", priority: "LOW", site: 4, day: -6, ageDays: 8 });
  await seedWorkOrder({ title: "Guest floor AC not cooling", stage: "DRAFT", priority: "MEDIUM", site: 0, day: 5, requestedById: portalUser.id });

  // ---------------- Preventive maintenance ----------------
  for (const [index, site] of sites.slice(0, 3).entries()) {
    const title = `Preventive maintenance - cycle ${index + 1}`;

    if (!(await prisma.maintenancePlan.findFirst({ where: { organizationId, title } }))) {
      await prisma.maintenancePlan.create({
        data: {
          organizationId, assetId: site.assetIds[0]!, title,
          description: "Scheduled preventive maintenance visit.",
          intervalDays: 90, leadDays: 7, nextDueAt: daysFromNow(20 + index * 15),
        },
      });
    }
  }

  const counts = {
    users: await prisma.membership.count({ where: { organizationId } }),
    customers: await prisma.customer.count({ where: { organizationId } }),
    assets: await prisma.asset.count(),
    workOrders: await prisma.workOrder.count(),
    inventoryItems: await prisma.inventoryItem.count(),
    checklistTemplates: await prisma.checklistTemplate.count(),
  };
  console.table(counts);
}

main()
  .catch((error) => {
    console.error("Demo seed failed:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
