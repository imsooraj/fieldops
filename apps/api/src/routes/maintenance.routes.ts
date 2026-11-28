import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { OFFICE_ROLES, ROLES } from "../constants/roles.js";
import * as service from "../services/maintenance.service.js";
import { createPlanSchema, updatePlanSchema } from "../validators/maintenance.validator.js";
import { handle } from "../utils/handler.js";
import { getAuth, ok, uuidParam } from "../utils/http.js";

const maintenanceRouter = Router();
const write = authorizeRoles(ROLES.ADMIN, ROLES.MANAGER, ROLES.DISPATCHER);

maintenanceRouter.use(authenticate, authorizeRoles(...OFFICE_ROLES));

maintenanceRouter.get(
  "/",
  handle(async (_req, res) => ok(res, await service.listPlans(getAuth(res).organizationId)))
);

maintenanceRouter.post(
  "/",
  write,
  handle(async (req, res) => {
    const input = createPlanSchema.parse(req.body);
    ok(res, await service.createPlan(getAuth(res), input), "Plan created", 201);
  })
);

maintenanceRouter.patch(
  "/:planId",
  write,
  handle(async (req, res) => {
    const input = updatePlanSchema.parse(req.body);
    ok(res, await service.updatePlan(getAuth(res), uuidParam(req, "planId"), input));
  })
);

export default maintenanceRouter;
