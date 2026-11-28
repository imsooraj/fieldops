import type { z } from "zod";

import { prisma } from "../config/database.js";
import { notFound } from "../errors/app-error.js";
import type { AuthContext } from "../types/auth.types.js";
import type {
  createPlanSchema,
  updatePlanSchema,
} from "../validators/maintenance.validator.js";
import { createAuditLog } from "./audit-logs.service.js";
import { createWorkOrder } from "./work-orders.service.js";

const include = {
  asset: {
    select: { id: true, name: true, site: { select: { name: true } } },
  },
} as const;

export const listPlans = (organizationId: string) =>
  prisma.maintenancePlan.findMany({
    where: { organizationId },
    orderBy: { nextDueAt: "asc" },
    include,
  });

export async function createPlan(auth: AuthContext, input: z.infer<typeof createPlanSchema>) {
  const asset = await prisma.asset.findFirst({
    where: { id: input.assetId, site: { customer: { organizationId: auth.organizationId } } },
  });

  if (!asset) throw notFound("Asset");

  return prisma.$transaction(async (tx) => {
    const plan = await tx.maintenancePlan.create({
      data: { ...input, organizationId: auth.organizationId },
      include,
    });
    await createAuditLog(tx, {
      organizationId: auth.organizationId,
      actorId: auth.userId,
      action: "MAINTENANCE_PLAN_CREATED",
      entityType: "MAINTENANCE_PLAN",
      entityId: plan.id,
    });
    return plan;
  });
}

export async function updatePlan(
  auth: AuthContext,
  planId: string,
  input: z.infer<typeof updatePlanSchema>
) {
  const result = await prisma.maintenancePlan.updateMany({
    where: { id: planId, organizationId: auth.organizationId },
    data: input,
  });

  if (result.count !== 1) throw notFound("Maintenance plan");

  return prisma.maintenancePlan.findUniqueOrThrow({ where: { id: planId }, include });
}

/*
 * Creates the work order for every plan that is within its lead time.
 * Safe to run repeatedly: advancing nextDueAt is a compare-and-set, and
 * (planId, plannedFor) is unique.
 */
export async function generateDueMaintenance(now = new Date()): Promise<number> {
  const plans = await prisma.maintenancePlan.findMany({
    where: { isActive: true, asset: { isActive: true } },
    include: { asset: { select: { siteId: true } } },
  });
  let created = 0;

  for (const plan of plans) {
    if (plan.nextDueAt.getTime() - plan.leadDays * 86_400_000 > now.getTime()) continue;

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.maintenancePlan.updateMany({
        where: { id: plan.id, nextDueAt: plan.nextDueAt, isActive: true },
        data: { nextDueAt: new Date(plan.nextDueAt.getTime() + plan.intervalDays * 86_400_000) },
      });

      if (claimed.count !== 1) return;

      await createWorkOrder(
        {
          organizationId: plan.organizationId,
          actorId: null,
          maintenance: { planId: plan.id, plannedFor: plan.nextDueAt },
          input: {
            siteId: plan.asset.siteId,
            assetId: plan.assetId,
            title: plan.title,
            description: plan.description,
            priority: plan.priority,
            scheduledStart: plan.nextDueAt,
            scheduledEnd: new Date(plan.nextDueAt.getTime() + 2 * 3_600_000),
            requiredSkills: [],
          },
        },
        tx
      );
      created += 1;
    });
  }

  return created;
}
