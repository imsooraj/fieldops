import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { ROLES } from "../constants/roles.js";
import {
  getReviewQueueController,
  reviewByReportController,
} from "../controllers/reviews.controller.js";

// Mounted at the API root, so guards are listed per route.
const reviewsRouter = Router();
const reviewer = [authenticate, authorizeRoles(ROLES.MANAGER, ROLES.ADMIN)];

reviewsRouter.get("/reviews/queue", reviewer, getReviewQueueController);
reviewsRouter.post("/service-reports/:reportId/review", reviewer, reviewByReportController);

export default reviewsRouter;
