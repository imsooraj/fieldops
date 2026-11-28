import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { credentialRateLimit } from "../middleware/security.middleware.js";
import { createInvitationController } from "../controllers/invitations.controller.js";
import {
  acceptInvitationController,
  listInvitationsController,
  previewInvitationController,
  revokeInvitationController,
} from "../controllers/admin.controller.js";
import { ROLES } from "../constants/roles.js";

const invitationsRouter = Router();
const admin = [authenticate, authorizeRoles(ROLES.ADMIN)];

// Public: the one-time token is the credential.
invitationsRouter.get("/accept/:token", credentialRateLimit, previewInvitationController);
invitationsRouter.post("/accept", credentialRateLimit, acceptInvitationController);

invitationsRouter.get("/", admin, listInvitationsController);
invitationsRouter.post("/", admin, createInvitationController);
invitationsRouter.post("/:invitationId/revoke", admin, revokeInvitationController);

export default invitationsRouter;
