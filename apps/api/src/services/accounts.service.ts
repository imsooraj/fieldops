import { prisma } from "../config/database.js";
import { AppError } from "../errors/app-error.js";
import { hashInvitationToken } from "../utils/invitation-token.js";
import { getInvitationStatus } from "../utils/invitation-validation.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import { generateSecureToken, hashToken } from "../utils/secure-token.js";
import { createAuditLog } from "./audit-logs.service.js";
import { passwordResetEmail } from "./email-templates.js";
import { isEmailConfigured, sendEmail } from "./email.service.js";

export const webUrl = (path: string) =>
  `${process.env.WEB_ORIGIN || "http://localhost:5173"}${path}`;

// Without an email provider, one-time links are returned to the administrator.
export const exposeOneTimeLinks = () =>
  process.env.EXPOSE_ONE_TIME_LINKS === "true" ||
  (process.env.EXPOSE_ONE_TIME_LINKS !== "false" &&
    process.env.NODE_ENV !== "production" &&
    !isEmailConfigured());

const RESET_LIFETIME_MS = 60 * 60 * 1000;
const RESET_COOLDOWN_MS = 60 * 1000;

const invalidInvitation = () =>
  new AppError("This invitation is invalid or has expired", 400, "INVALID_INVITATION");

async function findPendingInvitation(token: string) {
  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash: hashInvitationToken(token) },
    include: { organization: { select: { id: true, name: true } } },
  });

  if (!invitation || getInvitationStatus(invitation) !== "PENDING") {
    throw invalidInvitation();
  }

  return invitation;
}

export async function previewInvitation(token: string) {
  const invitation = await findPendingInvitation(token);
  const existing = await prisma.user.findUnique({
    where: { email: invitation.email },
    select: { id: true },
  });

  return {
    email: invitation.email,
    role: invitation.role,
    organizationName: invitation.organization.name,
    hasAccount: Boolean(existing),
  };
}

export async function acceptInvitation(input: { token: string; name: string; password: string }) {
  const invitation = await findPendingInvitation(input.token);
  const existing = await prisma.user.findUnique({ where: { email: invitation.email } });

  // An existing account must prove ownership before joining another organization.
  if (existing && !(await verifyPassword(input.password, existing.passwordHash))) {
    throw new AppError("Enter the password of your existing account", 401, "INVALID_CREDENTIALS");
  }

  const passwordHash = existing ? null : await hashPassword(input.password);

  await prisma.$transaction(async (tx) => {
    // Claim the invitation first so it cannot be used twice.
    const claimed = await tx.invitation.updateMany({
      where: { id: invitation.id, acceptedAt: null, revokedAt: null },
      data: { acceptedAt: new Date() },
    });

    if (claimed.count !== 1) throw invalidInvitation();

    const user =
      existing ??
      (await tx.user.create({
        data: { name: input.name, email: invitation.email, passwordHash: passwordHash! },
      }));

    const membership = { role: invitation.role, customerId: invitation.customerId };

    await tx.membership.upsert({
      where: {
        userId_organizationId: { userId: user.id, organizationId: invitation.organizationId },
      },
      create: { ...membership, userId: user.id, organizationId: invitation.organizationId },
      update: membership,
    });

    if (invitation.role === "TECHNICIAN") {
      await tx.technicianProfile.upsert({
        where: { userId: user.id },
        create: { userId: user.id },
        update: {},
      });
    }

    await createAuditLog(tx, {
      organizationId: invitation.organizationId,
      actorId: user.id,
      action: "INVITATION_ACCEPTED",
      entityType: "INVITATION",
      entityId: invitation.id,
      metadata: { role: invitation.role },
    });
  });

  return { email: invitation.email };
}

export async function createPasswordReset(organizationId: string, actorId: string, userId: string) {
  const member = await prisma.membership.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    include: { user: { select: { name: true, email: true } } },
  });

  if (!member) throw new AppError("User not found", 404, "USER_NOT_FOUND");

  // A reset affects every organization the account belongs to.
  if ((await prisma.membership.count({ where: { userId } })) > 1) {
    throw new AppError(
      "This account belongs to several organizations and cannot be reset here",
      409,
      "SHARED_ACCOUNT"
    );
  }

  const token = generateSecureToken();
  const expiresAt = new Date(Date.now() + RESET_LIFETIME_MS);

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.passwordResetToken.create({
      data: { userId, tokenHash: hashToken(token), expiresAt },
    });
    await createAuditLog(tx, {
      organizationId,
      actorId,
      action: "PASSWORD_RESET_ISSUED",
      entityType: "USER",
      entityId: userId,
    });
  });

  const url = webUrl(`/reset-password?token=${token}`);
  const emailSent = await sendEmail(
    passwordResetEmail({ to: member.user.email, name: member.user.name, url })
  );

  return {
    expiresAt,
    emailSent,
    email: member.user.email,
    resetUrl: exposeOneTimeLinks() ? url : null,
  };
}

/*
 * Self-service "forgot password". The caller always gets the same answer, so it
 * cannot be used to discover accounts. Ownership of the mailbox is the proof,
 * which is why accounts in several organizations are allowed here.
 */
export async function requestPasswordReset(email: string) {
  if (!isEmailConfigured()) return;

  const user = await prisma.user.findUnique({
    where: { email },
    include: { memberships: { select: { organizationId: true }, take: 1 } },
  });

  if (!user || user.status !== "ACTIVE") return;

  // Stops the endpoint being used to flood someone's inbox.
  const recent = await prisma.passwordResetToken.findFirst({
    where: { userId: user.id, createdAt: { gt: new Date(Date.now() - RESET_COOLDOWN_MS) } },
  });

  if (recent) return;

  const token = generateSecureToken();

  await prisma.$transaction(async (tx) => {
    // Earlier links stay valid, so a stranger cannot cancel an administrator's link.
    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + RESET_LIFETIME_MS),
      },
    });

    if (user.memberships[0]) {
      await createAuditLog(tx, {
        organizationId: user.memberships[0].organizationId,
        actorId: user.id,
        action: "PASSWORD_RESET_REQUESTED",
        entityType: "USER",
        entityId: user.id,
      });
    }
  });

  await sendEmail(
    passwordResetEmail({
      to: user.email,
      name: user.name,
      url: webUrl(`/reset-password?token=${token}`),
    })
  );
}

export async function resetPassword(token: string, password: string) {
  const passwordHash = await hashPassword(password);

  await prisma.$transaction(async (tx) => {
    const record = await tx.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    const claimed = record
      ? await tx.passwordResetToken.updateMany({
          where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
          data: { usedAt: new Date() },
        })
      : { count: 0 };

    if (!record || claimed.count !== 1) {
      throw new AppError("This reset link is invalid or has expired", 400, "INVALID_RESET_TOKEN");
    }

    await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
    await tx.passwordResetToken.updateMany({
      where: { userId: record.userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    // A reset may follow a stolen password, so no device keeps receiving alerts.
    await tx.pushSubscription.deleteMany({ where: { userId: record.userId } });
    await tx.session.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });
}

export async function changePassword(
  userId: string,
  currentSessionToken: string,
  currentPassword: string,
  newPassword: string
) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new AppError("Current password is incorrect", 400, "INVALID_CREDENTIALS");
  }

  const passwordHash = await hashPassword(newPassword);

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    // Sign out every other device.
    prisma.session.updateMany({
      where: { userId, revokedAt: null, tokenHash: { not: hashToken(currentSessionToken) } },
      data: { revokedAt: new Date() },
    }),
  ]);
}
