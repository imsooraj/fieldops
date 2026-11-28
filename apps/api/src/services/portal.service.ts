import type { z } from "zod";

import { prisma } from "../config/database.js";
import { AppError, notFound } from "../errors/app-error.js";
import type { AuthContext } from "../types/auth.types.js";
import type { serviceRequestSchema } from "../validators/portal.validator.js";
import { findUserIdsByRole, notifyUsers } from "./notify.service.js";
import { createWorkOrder } from "./work-orders.service.js";

// Customer self-service. Everything is limited to the member's own customer.
function customerIdOf(auth: AuthContext): string {
  if (!auth.customerId) {
    throw new AppError("Your account is not linked to a customer", 403, "NO_CUSTOMER_LINK");
  }

  return auth.customerId;
}

export const getPortalSites = (auth: AuthContext) =>
  prisma.site.findMany({
    where: { customerId: customerIdOf(auth), customer: { organizationId: auth.organizationId } },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      address: true,
      city: true,
      assets: {
        where: { isActive: true },
        select: { id: true, name: true, type: true, warrantyExpiresAt: true },
      },
    },
  });

// A request enters the workflow as a DRAFT for a dispatcher to triage.
export async function createServiceRequest(
  auth: AuthContext,
  input: z.infer<typeof serviceRequestSchema>
) {
  const site = await prisma.site.findFirst({
    where: {
      id: input.siteId,
      customerId: customerIdOf(auth),
      customer: { organizationId: auth.organizationId },
    },
  });

  if (!site) throw notFound("Site");

  return prisma.$transaction(async (tx) => {
    const workOrder = await createWorkOrder(
      {
        organizationId: auth.organizationId,
        actorId: auth.userId,
        requestedById: auth.userId,
        input: { ...input, priority: "MEDIUM", requiredSkills: [], asDraft: true },
      },
      tx
    );

    await notifyUsers(tx, {
      userIds: await findUserIdsByRole(tx, auth.organizationId, ["ADMIN", "DISPATCHER"]),
      type: "SERVICE_REQUEST_RECEIVED",
      message: `New service request: ${workOrder.title}`,
      data: { workOrderId: workOrder.id },
    });

    return { id: workOrder.id, title: workOrder.title, status: workOrder.status };
  });
}
