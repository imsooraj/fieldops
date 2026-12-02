
import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { createInvitationSchema } from "../validators/invitations.validator.js";
import { createInvitation } from "../services/invitations.service.js";
import { exposeOneTimeLinks, webUrl } from "../services/accounts.service.js";
import { prisma } from "../config/database.js";
import { invitationEmail } from "../services/email-templates.js";
import { sendEmail } from "../services/email.service.js";

export async function createInvitationController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // 1. Read authenticated context.
    const auth = res.locals.auth;

    if (!auth) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    // 2. Only administrators can invite employees.
    if (auth.role !== "ADMIN") {
      res.status(403).json({
        success: false,
        message: "You are not authorized to invite employees",
      });
      return;
    }

    // 3. Validate request body.
    const validation = createInvitationSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid invitation details",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    // 4. Create invitation using authenticated identity.
    const result = await createInvitation({
      email: validation.data.email,
      role: validation.data.role,
      customerId: validation.data.customerId,
      organizationId: auth.organizationId,
      invitedById: auth.userId,
    });

    // 5. Email the one-time link when a provider is configured.
    const acceptUrl = webUrl(`/accept-invitation?token=${result.token}`);
    const [organization, inviter] = await Promise.all([
      prisma.organization.findUniqueOrThrow({
        where: { id: auth.organizationId },
        select: { name: true },
      }),
      prisma.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { name: true } }),
    ]);
    const emailSent = await sendEmail(
      invitationEmail({
        to: result.invitation.email,
        organizationName: organization.name,
        inviterName: inviter.name,
        role: result.invitation.role,
        url: acceptUrl,
      })
    );

    // 6. Return invitation metadata.
    // The accept link is included only when no email delivery is configured.
    res.status(201).json({
      success: true,
      message: emailSent ? "Invitation emailed" : "Invitation created successfully",
      data: {
        id: result.invitation.id,
        email: result.invitation.email,
        role: result.invitation.role,
        expiresAt: result.invitation.expiresAt,
        emailSent,
        acceptUrl: exposeOneTimeLinks() ? acceptUrl : null,
      },
    });
  } catch (error) {
    next(error);
  }
}
