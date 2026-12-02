import { Router } from "express";

import {
  loginController,
  logoutController,
} from "../controllers/auth.controller.js";
import {
  authConfigController,
  changePasswordController,
  forgotPasswordController,
  refreshSessionController,
  resetPasswordController,
} from "../controllers/admin.controller.js";
import { getCurrentUserController } from "../controllers/current-user.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { credentialRateLimit } from "../middleware/security.middleware.js";

const authRouter = Router();

authRouter.post("/login", credentialRateLimit, loginController);
authRouter.post("/logout", logoutController);
authRouter.post("/refresh", authenticate, refreshSessionController);
authRouter.get("/config", authConfigController);
authRouter.post("/forgot-password", credentialRateLimit, forgotPasswordController);
authRouter.post("/reset-password", credentialRateLimit, resetPasswordController);
authRouter.post("/change-password", authenticate, credentialRateLimit, changePasswordController);

authRouter.get(
  "/me",
  authenticate,
  getCurrentUserController
);

export default authRouter;
