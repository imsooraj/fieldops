import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";
import { ROLES } from "../constants/roles.js";
import { notFound } from "../errors/app-error.js";
import type { AuthContext } from "../types/auth.types.js";

export const inOrganization = (organizationId: string) =>
  ({ site: { customer: { organizationId } } }) satisfies Prisma.WorkOrderWhereInput;

/*
 * The single definition of "which work orders can this user see".
 * Office staff: the organization. Technicians: jobs they are assigned to.
 * Customers: jobs at their own sites.
 */
export function workOrderScope(auth: AuthContext): Prisma.WorkOrderWhereInput {
  if (auth.role === ROLES.CUSTOMER) {
    return {
      site: {
        customer: {
          organizationId: auth.organizationId,
          // A portal member without a customer link sees nothing.
          id: auth.customerId ?? "__none__",
        },
      },
    };
  }

  if (auth.role === ROLES.TECHNICIAN) {
    return {
      ...inOrganization(auth.organizationId),
      assignments: { some: { technicianId: auth.userId, unassignedAt: null } },
    };
  }

  return inOrganization(auth.organizationId);
}

// Returns 404 (not 403) so record existence is not leaked.
export async function assertWorkOrderAccess(
  auth: AuthContext,
  workOrderId: string,
  db: Prisma.TransactionClient = prisma
) {
  const workOrder = await db.workOrder.findFirst({
    where: { AND: [{ id: workOrderId }, workOrderScope(auth)] },
    select: { id: true, title: true, status: true },
  });

  if (!workOrder) {
    throw notFound("Work order");
  }

  return workOrder;
}
