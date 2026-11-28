import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { ALL_ROLES, OFFICE_ROLES, STAFF_ROLES } from "../constants/roles.js";
import * as controller from "../controllers/dashboard.controller.js";

const dashboardRouter = Router();

dashboardRouter.get(
  "/summary",
  authenticate,
  authorizeRoles(...ALL_ROLES),
  controller.getDashboardSummaryController
);

export const analyticsRouter = Router();
analyticsRouter.get(
  "/",
  authenticate,
  authorizeRoles(...OFFICE_ROLES),
  controller.getAnalyticsController
);

export const scheduleRouter = Router();
scheduleRouter.use(authenticate, authorizeRoles(...STAFF_ROLES));
scheduleRouter.get("/", controller.getScheduleController);
scheduleRouter.get("/route-plan", controller.getRoutePlanController);

export default dashboardRouter;
