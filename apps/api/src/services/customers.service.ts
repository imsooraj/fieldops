import type { z } from "zod";

import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";
import { notFound } from "../errors/app-error.js";
import type { AuthContext } from "../types/auth.types.js";
import type {
  contactSchema,
  createAssetSchema,
  createCustomerSchema,
  createSiteSchema,
  updateAssetSchema,
  updateCustomerSchema,
  updateSiteSchema,
} from "../validators/customers.validator.js";
import { createAuditLog } from "./audit-logs.service.js";

// Customers, their contacts, sites and equipment: one ownership chain.

const contains = (value: string) => ({ contains: value, mode: "insensitive" as const });

// Optional form fields arrive as "" and are stored as NULL.
function blankToNull<T extends Record<string, unknown>>(data: T): T {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, value === "" ? null : value])
  ) as T;
}

async function audit(
  tx: Prisma.TransactionClient,
  auth: AuthContext,
  action: string,
  entityType: string,
  entityId: string
) {
  await createAuditLog(tx, {
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action,
    entityType,
    entityId,
  });
}

// ---------------- Customers ----------------

export async function getCustomers(organizationId: string, search?: string) {
  return prisma.customer.findMany({
    where: { organizationId, ...(search && { name: contains(search) }) },
    orderBy: { name: "asc" },
    include: { _count: { select: { sites: true } } },
  });
}

export async function getCustomerById(organizationId: string, customerId: string) {
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, organizationId },
    include: {
      contacts: { orderBy: [{ isPrimary: "desc" }, { name: "asc" }] },
      sites: { orderBy: { name: "asc" }, include: { _count: { select: { assets: true } } } },
    },
  });

  if (!customer) throw notFound("Customer");

  const workOrders = await prisma.workOrder.findMany({
    where: { site: { customerId } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, title: true, status: true, priority: true, createdAt: true },
  });

  return { ...customer, workOrders };
}

export async function createCustomer(
  input: z.infer<typeof createCustomerSchema>,
  organizationId: string
) {
  return prisma.customer.create({
    data: {
      name: input.name,
      email: input.email || null,
      phone: input.phone || null,
      organizationId,
    },
  });
}

async function assertCustomer(
  tx: Prisma.TransactionClient,
  organizationId: string,
  customerId: string
) {
  const customer = await tx.customer.findFirst({
    where: { id: customerId, organizationId },
    select: { id: true },
  });

  if (!customer) throw notFound("Customer");
}

export async function updateCustomer(
  auth: AuthContext,
  customerId: string,
  input: z.infer<typeof updateCustomerSchema>
) {
  return prisma.$transaction(async (tx) => {
    await assertCustomer(tx, auth.organizationId, customerId);
    const customer = await tx.customer.update({
      where: { id: customerId },
      data: blankToNull(input) as Prisma.CustomerUpdateInput,
    });
    await audit(tx, auth, "CUSTOMER_UPDATED", "CUSTOMER", customerId);
    return customer;
  });
}

export async function addContact(
  auth: AuthContext,
  customerId: string,
  input: z.infer<typeof contactSchema>
) {
  return prisma.$transaction(async (tx) => {
    await assertCustomer(tx, auth.organizationId, customerId);

    if (input.isPrimary) {
      await tx.customerContact.updateMany({ where: { customerId }, data: { isPrimary: false } });
    }

    const contact = await tx.customerContact.create({
      data: { ...blankToNull(input), customerId },
    });
    await audit(tx, auth, "CUSTOMER_CONTACT_ADDED", "CUSTOMER", customerId);
    return contact;
  });
}

export async function removeContact(auth: AuthContext, customerId: string, contactId: string) {
  await prisma.$transaction(async (tx) => {
    await assertCustomer(tx, auth.organizationId, customerId);
    const result = await tx.customerContact.deleteMany({ where: { id: contactId, customerId } });
    if (result.count !== 1) throw notFound("Contact");
    await audit(tx, auth, "CUSTOMER_CONTACT_REMOVED", "CUSTOMER", customerId);
  });
}

// ---------------- Sites ----------------

export async function getSites(
  organizationId: string,
  filters: { search?: string; customerId?: string }
) {
  return prisma.site.findMany({
    where: {
      customer: { organizationId },
      ...(filters.customerId && { customerId: filters.customerId }),
      ...(filters.search && {
        OR: [
          { name: contains(filters.search) },
          { city: contains(filters.search) },
          { address: contains(filters.search) },
          { customer: { name: contains(filters.search) } },
        ],
      }),
    },
    orderBy: { name: "asc" },
    include: {
      customer: { select: { id: true, name: true } },
      _count: { select: { assets: true, workOrders: true } },
    },
  });
}

export async function getSiteById(organizationId: string, siteId: string) {
  const site = await prisma.site.findFirst({
    where: { id: siteId, customer: { organizationId } },
    include: {
      customer: { select: { id: true, name: true } },
      assets: { orderBy: { name: "asc" } },
      workOrders: {
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, title: true, status: true, priority: true, createdAt: true },
      },
    },
  });

  if (!site) throw notFound("Site");

  return site;
}

export async function createSite(auth: AuthContext, input: z.infer<typeof createSiteSchema>) {
  return prisma.$transaction(async (tx) => {
    await assertCustomer(tx, auth.organizationId, input.customerId);
    const site = await tx.site.create({ data: blankToNull(input) });
    await audit(tx, auth, "SITE_CREATED", "SITE", site.id);
    return site;
  });
}

export async function updateSite(
  auth: AuthContext,
  siteId: string,
  input: z.infer<typeof updateSiteSchema>
) {
  await getSiteById(auth.organizationId, siteId);

  return prisma.$transaction(async (tx) => {
    const site = await tx.site.update({
      where: { id: siteId },
      data: blankToNull(input) as Prisma.SiteUpdateInput,
    });
    await audit(tx, auth, "SITE_UPDATED", "SITE", siteId);
    return site;
  });
}

// ---------------- Assets ----------------

export async function getAssets(
  organizationId: string,
  filters: { search?: string; siteId?: string; warranty?: "expiring" | "expired" }
) {
  const now = new Date();
  const soon = new Date(now.getTime() + 60 * 86_400_000);

  return prisma.asset.findMany({
    where: {
      site: { customer: { organizationId } },
      ...(filters.siteId && { siteId: filters.siteId }),
      ...(filters.warranty === "expiring" && { warrantyExpiresAt: { gte: now, lte: soon } }),
      ...(filters.warranty === "expired" && { warrantyExpiresAt: { lt: now } }),
      ...(filters.search && {
        OR: [
          { name: contains(filters.search) },
          { type: contains(filters.search) },
          { serialNumber: contains(filters.search) },
        ],
      }),
    },
    orderBy: { name: "asc" },
    include: {
      site: { select: { id: true, name: true, customer: { select: { name: true } } } },
    },
  });
}

// Includes the maintenance history of the equipment.
export async function getAssetById(organizationId: string, assetId: string) {
  const asset = await prisma.asset.findFirst({
    where: { id: assetId, site: { customer: { organizationId } } },
    include: {
      site: { select: { id: true, name: true, customer: { select: { id: true, name: true } } } },
      maintenancePlans: { orderBy: { nextDueAt: "asc" } },
      workOrders: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          createdAt: true,
          completedAt: true,
        },
      },
    },
  });

  if (!asset) throw notFound("Asset");

  return asset;
}

function assetData(input: z.infer<typeof updateAssetSchema>) {
  const { notes, ...fields } = input;

  return {
    ...blankToNull(fields),
    ...(notes !== undefined && { maintenanceDetails: { notes } }),
    // A changed warranty date should be announced again.
    ...(input.warrantyExpiresAt !== undefined && { warrantyNotifiedAt: null }),
  };
}

export async function createAsset(auth: AuthContext, input: z.infer<typeof createAssetSchema>) {
  await getSiteById(auth.organizationId, input.siteId);

  return prisma.$transaction(async (tx) => {
    const asset = await tx.asset.create({
      data: assetData(input) as Prisma.AssetUncheckedCreateInput,
    });
    await audit(tx, auth, "ASSET_CREATED", "ASSET", asset.id);
    return asset;
  });
}

export async function updateAsset(
  auth: AuthContext,
  assetId: string,
  input: z.infer<typeof updateAssetSchema>
) {
  await getAssetById(auth.organizationId, assetId);

  return prisma.$transaction(async (tx) => {
    const asset = await tx.asset.update({
      where: { id: assetId },
      data: assetData(input) as Prisma.AssetUpdateInput,
    });
    await audit(tx, auth, "ASSET_UPDATED", "ASSET", assetId);
    return asset;
  });
}
