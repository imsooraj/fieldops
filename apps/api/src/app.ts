import express, { Router } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";

import healthRouter from "./routes/health.routes.js";
import workOrdersRouter from "./routes/work-orders.routes.js";
import customersRouter, { assetsRouter, sitesRouter } from "./routes/customers.routes.js";
import authRouter from "./routes/auth.routes.js";
import dashboardRouter, { analyticsRouter, scheduleRouter } from "./routes/dashboard.routes.js";
import auditLogsRouter from "./routes/audit-logs.routes.js";
import notificationsRouter from "./routes/notifications.routes.js";
import sseRouter from "./routes/sse.routes.js";
import invitationsRouter from "./routes/invitations.routes.js";
import usersRouter from "./routes/users.routes.js";
import techniciansRouter from "./routes/technicians.routes.js";
import inspectionsRouter from "./routes/inspections.routes.js";
import checklistTemplatesRouter from "./routes/checklist-templates.routes.js";
import inventoryRouter from "./routes/inventory.routes.js";
import slaRouter from "./routes/sla.routes.js";
import organizationRouter from "./routes/organization.routes.js";
import maintenanceRouter from "./routes/maintenance.routes.js";
import portalRouter, { searchRouter } from "./routes/portal.routes.js";
import reviewsRouter from "./routes/reviews.routes.js";

import { authenticate } from "./middleware/auth.middleware.js";
import { getCurrentUserController } from "./controllers/current-user.controller.js";
import requestLogger from "./middleware/request-logger.middleware.js";
import notFoundHandler from "./middleware/not-found.middleware.js";
import errorHandler from "./middleware/error-handler.middleware.js";
import { apiRateLimit, cors, verifyOrigin } from "./middleware/security.middleware.js";

const app = express();

if (process.env.TRUST_PROXY) {
  app.set("trust proxy", Number(process.env.TRUST_PROXY));
}

// Global middleware.
app.use(helmet());
app.use(cors);
app.use(requestLogger);
app.use(verifyOrigin);
app.use(express.json({ limit: "200kb" }));
app.use(cookieParser());

app.use("/health", healthRouter);

const api = Router();

api.use(apiRateLimit);
api.get("/me", authenticate, getCurrentUserController);
api.use("/auth", authRouter);
api.use("/work-orders", inspectionsRouter);
api.use("/work-orders", workOrdersRouter);
api.use("/work-orders", auditLogsRouter);
api.use("/customers", customersRouter);
api.use("/sites", sitesRouter);
api.use("/assets", assetsRouter);
api.use("/dashboard", dashboardRouter);
api.use("/analytics", analyticsRouter);
api.use("/schedule", scheduleRouter);
api.use("/notifications", notificationsRouter);
api.use("/events", sseRouter);
api.use("/invitations", invitationsRouter);
api.use("/users", usersRouter);
api.use("/technicians", techniciansRouter);
api.use("/checklist-templates", checklistTemplatesRouter);
api.use("/inventory-items", inventoryRouter);
api.use("/sla", slaRouter);
api.use("/organization", organizationRouter);
api.use("/maintenance-plans", maintenanceRouter);
api.use("/portal", portalRouter);
api.use("/search", searchRouter);
api.use(reviewsRouter);

app.use("/api/v1", api);

// Error handling.
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
