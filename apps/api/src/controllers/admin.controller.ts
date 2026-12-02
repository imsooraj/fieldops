import * as accounts from "../services/accounts.service.js";
import * as admin from "../services/admin.service.js";
import { isEmailConfigured } from "../services/email.service.js";
import { createSession, revokeSession } from "../services/sessions.service.js";
import * as schema from "../validators/admin.validator.js";
import { handle } from "../utils/handler.js";
import { getAuth, ok, paginationMeta, paginationSchema, uuidParam } from "../utils/http.js";

export const SESSION_COOKIE_NAME = "fieldops_session";

export const sessionCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === "true"
    : process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
});

// ---------------- Account lifecycle ----------------

// Rotates the session token: the old one stops working immediately.
export const refreshSessionController = handle(async (req, res) => {
  const { userId } = getAuth(res);
  const { session, token } = await createSession({ userId });

  await revokeSession(req.cookies[SESSION_COOKIE_NAME]);

  res.cookie(SESSION_COOKIE_NAME, token, {
    ...sessionCookieOptions(),
    expires: session.expiresAt,
  });
  ok(res, { expiresAt: session.expiresAt }, "Session refreshed");
});

export const previewInvitationController = handle(async (req, res) => {
  ok(res, await accounts.previewInvitation(String(req.params.token)));
});

export const acceptInvitationController = handle(async (req, res) => {
  const input = schema.acceptInvitationSchema.parse(req.body);
  ok(res, await accounts.acceptInvitation(input), "Invitation accepted", 201);
});

// Public: tells the sign-in screens whether email links are available.
export const authConfigController = handle(async (_req, res) => {
  ok(res, { emailEnabled: isEmailConfigured() });
});

export const forgotPasswordController = handle(async (req, res) => {
  const { email } = schema.forgotPasswordSchema.parse(req.body);

  // Not awaited: response time must not reveal whether the account exists.
  void accounts.requestPasswordReset(email).catch((error) => {
    console.error("Password reset request failed:", error);
  });

  ok(res, null, "If that email has an account, a reset link is on its way.", 202);
});

export const resetPasswordController = handle(async (req, res) => {
  const input = schema.resetPasswordSchema.parse(req.body);
  await accounts.resetPassword(input.token, input.password);
  ok(res, null, "Password updated. Please sign in.");
});

export const changePasswordController = handle(async (req, res) => {
  const input = schema.changePasswordSchema.parse(req.body);
  await accounts.changePassword(
    getAuth(res).userId,
    req.cookies[SESSION_COOKIE_NAME],
    input.currentPassword,
    input.newPassword
  );
  ok(res, null, "Password changed");
});

export const issuePasswordResetController = handle(async (req, res) => {
  const auth = getAuth(res);
  const result = await accounts.createPasswordReset(
    auth.organizationId,
    auth.userId,
    uuidParam(req, "userId")
  );
  ok(res, result, result.emailSent ? "Password reset email sent" : "Password reset created", 201);
});

// ---------------- Members and invitations ----------------

export const updateMemberController = handle(async (req, res) => {
  const input = schema.updateMemberSchema.parse(req.body);
  await admin.updateMember(getAuth(res), uuidParam(req, "userId"), input);
  ok(res, null, "User updated");
});

export const listInvitationsController = handle(async (_req, res) => {
  ok(res, await admin.listInvitations(getAuth(res).organizationId));
});

export const revokeInvitationController = handle(async (req, res) => {
  await admin.revokeInvitation(getAuth(res), uuidParam(req, "invitationId"));
  ok(res, null, "Invitation revoked");
});

// ---------------- Technician profiles ----------------

export const getTechnicianProfileController = handle(async (req, res) => {
  const auth = getAuth(res);
  const userId = req.params.userId ? uuidParam(req, "userId") : auth.userId;
  ok(res, await admin.getTechnicianProfile(auth.organizationId, userId));
});

export const saveTechnicianProfileController = handle(async (req, res) => {
  const auth = getAuth(res);
  const userId = req.params.userId ? uuidParam(req, "userId") : auth.userId;
  const input = schema.technicianProfileSchema.parse(req.body);
  ok(res, await admin.saveTechnicianProfile(auth, userId, input), "Profile saved");
});

// ---------------- Organization, teams, audit ----------------

export const getOrganizationController = handle(async (_req, res) => {
  ok(res, await admin.getOrganization(getAuth(res).organizationId));
});

export const updateOrganizationController = handle(async (req, res) => {
  const input = schema.organizationSchema.parse(req.body);
  ok(res, await admin.updateOrganization(getAuth(res), input), "Settings saved");
});

export const listTeamsController = handle(async (_req, res) => {
  ok(res, await admin.listTeams(getAuth(res).organizationId));
});

export const createTeamController = handle(async (req, res) => {
  const { name } = schema.teamSchema.parse(req.body);
  ok(res, await admin.createTeam(getAuth(res).organizationId, name), "Team created", 201);
});

export const deleteTeamController = handle(async (req, res) => {
  await admin.deleteTeam(getAuth(res).organizationId, uuidParam(req, "teamId"));
  ok(res, null, "Team removed");
});

export const listAuditEventsController = handle(async (req, res) => {
  const { page, limit } = paginationSchema.parse(req.query);
  const { data, total } = await admin.listAuditEvents(getAuth(res).organizationId, page, limit);
  res.json({ success: true, data, pagination: paginationMeta(total, page, limit) });
});
