import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";
import { findUserIdsByRole, notifyUsers } from "../services/notify.service.js";
import { OPEN_STATUSES } from "../services/work-orders.service.js";

type BreachField =
  | "responseBreachNotifiedAt"
  | "resolutionBreachNotifiedAt"
  | "overdueNotifiedAt";

// Marks each record before notifying, so every alert is sent exactly once.
async function alertWorkOrders(
  field: BreachField,
  where: Prisma.WorkOrderWhereInput,
  type: string,
  describe: (title: string) => string
): Promise<number> {
  const candidates = await prisma.workOrder.findMany({
    where: { ...where, [field]: null },
    take: 100,
    select: {
      id: true,
      title: true,
      site: { select: { customer: { select: { organizationId: true } } } },
    },
  });
  let sent = 0;

  for (const workOrder of candidates) {
    const { organizationId } = workOrder.site.customer;

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.workOrder.updateMany({
        where: { id: workOrder.id, [field]: null },
        data: { [field]: new Date() },
      });

      if (claimed.count !== 1) return;

      await notifyUsers(tx, {
        userIds: await findUserIdsByRole(tx, organizationId, ["ADMIN", "DISPATCHER", "MANAGER"]),
        type,
        message: describe(workOrder.title),
        data: { workOrderId: workOrder.id },
      });
      sent += 1;
    });
  }

  return sent;
}

async function alertExpiringWarranties(now: Date): Promise<number> {
  const assets = await prisma.asset.findMany({
    where: {
      isActive: true,
      warrantyNotifiedAt: null,
      warrantyExpiresAt: { gte: now, lte: new Date(now.getTime() + 30 * 86_400_000) },
    },
    take: 100,
    select: {
      id: true,
      name: true,
      warrantyExpiresAt: true,
      site: { select: { customer: { select: { organizationId: true } } } },
    },
  });

  for (const asset of assets) {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.asset.updateMany({
        where: { id: asset.id, warrantyNotifiedAt: null },
        data: { warrantyNotifiedAt: now },
      });

      if (claimed.count !== 1) return;

      await notifyUsers(tx, {
        userIds: await findUserIdsByRole(tx, asset.site.customer.organizationId, ["ADMIN", "MANAGER"]),
        type: "WARRANTY_EXPIRING",
        message: `Warranty for ${asset.name} expires on ${asset.warrantyExpiresAt!.toISOString().slice(0, 10)}`,
        data: { assetId: asset.id },
      });
    });
  }

  return assets.length;
}

export async function runMonitoring(now = new Date()) {
  const open = { in: OPEN_STATUSES };

  return {
    responseBreaches: await alertWorkOrders(
      "responseBreachNotifiedAt",
      { status: open, firstRespondedAt: null, responseDueAt: { lt: now } },
      "SLA_RESPONSE_BREACH",
      (title) => `SLA response target missed: ${title}`
    ),
    resolutionBreaches: await alertWorkOrders(
      "resolutionBreachNotifiedAt",
      { status: open, resolvedAt: null, resolutionDueAt: { lt: now } },
      "SLA_RESOLUTION_BREACH",
      (title) => `SLA resolution target missed: ${title}`
    ),
    overdue: await alertWorkOrders(
      "overdueNotifiedAt",
      { status: open, scheduledEnd: { lt: now } },
      "WORK_ORDER_OVERDUE",
      (title) => `Overdue: ${title}`
    ),
    warranties: await alertExpiringWarranties(now),
  };
}

// Removes data that no longer has a purpose (see docs/DATA-RETENTION.md).
export async function purgeExpiredRecords(now = new Date()) {
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);

  await prisma.$transaction([
    prisma.session.deleteMany({ where: { expiresAt: { lt: weekAgo } } }),
    prisma.idempotencyRecord.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: weekAgo } } }),
    prisma.outboxEvent.deleteMany({ where: { status: "COMPLETED", processedAt: { lt: weekAgo } } }),
  ]);
}
