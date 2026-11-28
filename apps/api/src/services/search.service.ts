import { prisma } from "../config/database.js";
import { ROLES } from "../constants/roles.js";
import type { AuthContext } from "../types/auth.types.js";
import { workOrderScope } from "../utils/scope.js";

// One search box across jobs, customers, sites and equipment.
export async function search(auth: AuthContext, term: string) {
  if (term.length < 2) {
    return { workOrders: [], customers: [], sites: [], assets: [] };
  }

  const contains = { contains: term, mode: "insensitive" as const };
  const office = auth.role !== ROLES.TECHNICIAN;
  const org = { customer: { organizationId: auth.organizationId } };

  const [workOrders, customers, sites, assets] = await Promise.all([
    prisma.workOrder.findMany({
      where: {
        AND: [workOrderScope(auth), { OR: [{ title: contains }, { description: contains }] }],
      },
      take: 8,
      select: { id: true, title: true, status: true },
    }),
    office
      ? prisma.customer.findMany({
          where: { organizationId: auth.organizationId, name: contains },
          take: 8,
          select: { id: true, name: true },
        })
      : [],
    office
      ? prisma.site.findMany({
          where: { ...org, OR: [{ name: contains }, { address: contains }, { city: contains }] },
          take: 8,
          select: { id: true, name: true, city: true },
        })
      : [],
    office
      ? prisma.asset.findMany({
          where: { site: org, OR: [{ name: contains }, { serialNumber: contains }] },
          take: 8,
          select: { id: true, name: true, serialNumber: true },
        })
      : [],
  ]);

  return { workOrders, customers, sites, assets };
}
