
import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { ROLES } from "../constants/roles.js";

import {
  getSLAPoliciesController,
  upsertSLAPolicyController,
  updateSLAPolicyStatusController,
} from "../controllers/sla.controller.js";

const slaRouter = Router();

slaRouter.use(authenticate);
slaRouter.get(
  "/policies",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  getSLAPoliciesController
);
slaRouter.use(authorizeRoles(ROLES.ADMIN));
slaRouter.put("/policies", upsertSLAPolicyController);
slaRouter.patch(
  "/policies/:policyId/status",
  updateSLAPolicyStatusController
);

export default slaRouter;
