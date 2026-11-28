import type { z } from "zod";

import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";
import { AppError, notFound } from "../errors/app-error.js";
import type { AuthContext } from "../types/auth.types.js";
import type {
  organizationSchema,
  technicianProfileSchema,
  updateMemberSchema,
} from "../validators/admin.validator.js";
import { getInvitationStatus } from "../utils/invitation-validation.js";
import { createAuditLog } from "./audit-logs.service.js";

async function requireMember(
  db: Prisma.TransactionClient,
  organizationId: string,
  userId: string
) {
  const member = await db.membership.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    include: { user: true },
  });

  if (!member) throw notFound("User");

  return member;
}

export async function updateMember(
  auth: AuthContext,
  userId: string,
  input: z.infer<typeof updateMemberSchema>
) {
  if (userId === auth.userId && (input.role || input.status)) {
    throw new AppError("You cannot change your own role or status", 409, "SELF_MODIFICATION");
  }

  await prisma.$transaction(async (tx) => {
    const member = await requireMember(tx, auth.organizationId, userId);
    const role = input.role ?? member.role;
    const customerId = input.customerId === undefined ? member.customerId : input.customerId;

    if (role === "CUSTOMER" && !customerId) {
      throw new AppError("Portal users must be linked to a customer", 400, "CUSTOMER_REQUIRED");
    }

    // Referenced records must belong to this organization.
    if (input.teamId) {
      const team = await tx.team.findFirst({
        where: { id: input.teamId, organizationId: auth.organizationId },
      });
      if (!team) throw notFound("Team");
    }

    if (input.customerId) {
      const customer = await tx.customer.findFirst({
        where: { id: input.customerId, organizationId: auth.organizationId },
      });
      if (!customer) throw notFound("Customer");
    }

    await tx.membership.update({
      where: { id: member.id },
      data: {
        role,
        customerId: role === "CUSTOMER" ? customerId : null,
        ...(input.teamId !== undefined && { teamId: input.teamId }),
      },
    });

    if (input.status) {
      await tx.user.update({ where: { id: userId }, data: { status: input.status } });
    }

    // Role or status changes take effect immediately.
    if (input.status === "INACTIVE" || (input.role && input.role !== member.role)) {
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await createAuditLog(tx, {
      organizationId: auth.organizationId,
      actorId: auth.userId,
      action: "MEMBER_UPDATED",
      entityType: "USER",
      entityId: userId,
      metadata: { ...input, previousRole: member.role },
    });
  });
}

export async function listInvitations(organizationId: string) {
  const invitations = await prisma.invitation.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      email: true,
      role: true,
      createdAt: true,
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true,
    },
  });

  return invitations.map((invitation) => ({
    ...invitation,
    status: getInvitationStatus(invitation),
  }));
}

export async function revokeInvitation(auth: AuthContext, invitationId: string) {
  await prisma.$transaction(async (tx) => {
    const revoked = await tx.invitation.updateMany({
      where: {
        id: invitationId,
        organizationId: auth.organizationId,
        acceptedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    if (revoked.count !== 1) throw notFound("Invitation");

    await createAuditLog(tx, {
      organizationId: auth.organizationId,
      actorId: auth.userId,
      action: "INVITATION_REVOKED",
      entityType: "INVITATION",
      entityId: invitationId,
    });
  });
}

export async function getTechnicianProfile(organizationId: string, userId: string) {
  await requireMember(prisma, organizationId, userId);

  return prisma.technicianProfile.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
}

export async function saveTechnicianProfile(
  auth: AuthContext,
  userId: string,
  input: z.infer<typeof technicianProfileSchema>
) {
  const member = await requireMember(prisma, auth.organizationId, userId);

  if (member.role !== "TECHNICIAN") {
    throw new AppError("Only technicians have a technician profile", 409, "NOT_A_TECHNICIAN");
  }

  return prisma.technicianProfile.upsert({
    where: { userId },
    create: { ...input, userId },
    update: input,
  });
}

export async function getOrganization(organizationId: string) {
  return prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
}

export async function updateOrganization(
  auth: AuthContext,
  input: z.infer<typeof organizationSchema>
) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.organization.findUniqueOrThrow({
      where: { id: auth.organizationId },
    });
    const organization = await tx.organization.update({
      where: { id: auth.organizationId },
      data: {
        ...(input.name && { name: input.name }),
        ...(input.settings && {
          settings: { ...(current.settings as object | null), ...input.settings },
        }),
      },
    });

    await createAuditLog(tx, {
      organizationId: auth.organizationId,
      actorId: auth.userId,
      action: "ORGANIZATION_UPDATED",
      entityType: "ORGANIZATION",
      entityId: auth.organizationId,
    });

    return organization;
  });
}

export const listTeams = (organizationId: string) =>
  prisma.team.findMany({
    where: { organizationId },
    orderBy: { name: "asc" },
    include: { members: { select: { userId: true, user: { select: { name: true } } } } },
  });

export const createTeam = (organizationId: string, name: string) =>
  prisma.team.create({ data: { organizationId, name } });

export async function deleteTeam(organizationId: string, teamId: string) {
  const result = await prisma.team.deleteMany({ where: { id: teamId, organizationId } });

  if (result.count !== 1) throw notFound("Team");
}

// Organization-wide audit trail for administrators and managers.
export async function listAuditEvents(organizationId: string, page: number, limit: number) {
  const where = { organizationId };
  const [data, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      include: { actor: { select: { id: true, name: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return { data, total };
}
