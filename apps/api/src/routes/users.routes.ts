import { Router } from "express";

import { getOrganizationUsersController } from "../controllers/users.controller.js";
import * as admin from "../controllers/admin.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { OFFICE_ROLES, ROLES } from "../constants/roles.js";

const usersRouter = Router();
const adminOnly = authorizeRoles(ROLES.ADMIN);
const office = authorizeRoles(...OFFICE_ROLES);
const technician = authorizeRoles(ROLES.TECHNICIAN);

usersRouter.use(authenticate);

usersRouter.get("/", office, getOrganizationUsersController);
usersRouter.get("/me/technician-profile", technician, admin.getTechnicianProfileController);
usersRouter.put("/me/technician-profile", technician, admin.saveTechnicianProfileController);
usersRouter.patch("/:userId", adminOnly, admin.updateMemberController);
usersRouter.post("/:userId/password-reset", adminOnly, admin.issuePasswordResetController);
usersRouter.get("/:userId/technician-profile", office, admin.getTechnicianProfileController);
usersRouter.put("/:userId/technician-profile", adminOnly, admin.saveTechnicianProfileController);

export default usersRouter;
