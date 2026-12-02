
import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";

import {
  getNotificationsController,
  markNotificationAsReadController,
  markAllNotificationsAsReadController,
} from "../controllers/notifications.controller.js";
import {
  deletePushSubscriptionController,
  pushConfigController,
  savePushSubscriptionController,
} from "../controllers/push.controller.js";

const notificationsRouter = Router();

// All notification endpoints require authentication.
notificationsRouter.use(authenticate);

// GET /api/v1/notifications
notificationsRouter.get(
  "/",
  getNotificationsController
);

// PATCH /api/v1/notifications/read-all
notificationsRouter.patch(
  "/read-all",
  markAllNotificationsAsReadController
);

// PATCH /api/v1/notifications/:notificationId/read
notificationsRouter.patch(
  "/:notificationId/read",
  markNotificationAsReadController
);

// Web Push subscriptions for this browser.
notificationsRouter.get("/push", pushConfigController);
notificationsRouter.put("/push/subscription", savePushSubscriptionController);
notificationsRouter.delete("/push/subscription", deletePushSubscriptionController);

export default notificationsRouter;
