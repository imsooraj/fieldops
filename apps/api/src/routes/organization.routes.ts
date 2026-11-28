import { Router } from "express";

import * as admin from "../controllers/admin.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { OFFICE_ROLES, ROLES } from "../constants/roles.js";

const organizationRouter = Router();
const adminOnly = authorizeRoles(ROLES.ADMIN);
const office = authorizeRoles(...OFFICE_ROLES);

organizationRouter.use(authenticate);

organizationRouter.get("/", office, admin.getOrganizationController);
organizationRouter.patch("/", adminOnly, admin.updateOrganizationController);
organizationRouter.get("/teams", office, admin.listTeamsController);
organizationRouter.post("/teams", adminOnly, admin.createTeamController);
organizationRouter.delete("/teams/:teamId", adminOnly, admin.deleteTeamController);
organizationRouter.get(
  "/audit-events",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  admin.listAuditEventsController
);

export default organizationRouter;
