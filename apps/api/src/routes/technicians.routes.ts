import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";

import { ROLES } from "../constants/roles.js";

import {
  getTechnicianAvailabilityController,
  getTechnicianDirectoryController,
} from "../controllers/technician-availability.controller.js";

const techniciansRouter = Router();

techniciansRouter.use(authenticate);

techniciansRouter.get(
  "/availability",
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.DISPATCHER,
    ROLES.MANAGER
  ),
  getTechnicianAvailabilityController
);

techniciansRouter.get(
  "/directory",
  authorizeRoles(ROLES.ADMIN, ROLES.DISPATCHER, ROLES.MANAGER),
  getTechnicianDirectoryController
);

export default techniciansRouter;