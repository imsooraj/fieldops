import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { authorizeWorkOrderAssignment } from "../middleware/authorize-work-order-assignment.middleware.js";
import { uploadFiles } from "../middleware/upload.middleware.js";
import { ALL_ROLES, OFFICE_ROLES, ROLES, STAFF_ROLES } from "../constants/roles.js";
import { WorkOrderStatus } from "../generated/prisma/client.js";

import * as workOrders from "../controllers/work-orders.controller.js";
import * as reports from "../controllers/service-reports.controller.js";
import * as reviews from "../controllers/reviews.controller.js";
import * as attachments from "../controllers/attachments.controller.js";
import * as extras from "../controllers/work-order-extras.controller.js";
import {
  assignWorkOrderController,
  removeWorkOrderAssignmentController,
  updateWorkOrderAssignmentController,
} from "../controllers/work-order-assignments.controller.js";

const workOrdersRouter = Router();

const anyone = authorizeRoles(...ALL_ROLES);
const staff = authorizeRoles(...STAFF_ROLES);
const office = authorizeRoles(...OFFICE_ROLES);
const dispatch = authorizeRoles(ROLES.ADMIN, ROLES.DISPATCHER);
const reviewer = authorizeRoles(ROLES.MANAGER, ROLES.ADMIN);
const technician = authorizeRoles(ROLES.TECHNICIAN);

workOrdersRouter.use(authenticate);

// Record-level access is enforced by workOrderScope in the services.
workOrdersRouter.get("/", anyone, workOrders.getWorkOrdersController);
workOrdersRouter.post("/", dispatch, workOrders.createWorkOrderController);

workOrdersRouter.get(
  "/technician/:workOrderId",
  technician,
  authorizeWorkOrderAssignment,
  workOrders.getWorkOrderByIdController
);

workOrdersRouter.get("/:workOrderId", anyone, workOrders.getWorkOrderByIdController);
workOrdersRouter.patch("/:workOrderId", dispatch, workOrders.updateWorkOrderController);

// Lifecycle. Role and state rules are enforced by the workflow service.
workOrdersRouter.patch("/:workOrderId/status", staff, workOrders.updateWorkOrderStatusController);

const actions: Record<string, WorkOrderStatus> = {
  publish: WorkOrderStatus.CREATED,
  accept: WorkOrderStatus.ACCEPTED,
  start: WorkOrderStatus.IN_PROGRESS,
  resume: WorkOrderStatus.IN_PROGRESS,
  pause: WorkOrderStatus.ON_HOLD,
  complete: WorkOrderStatus.COMPLETED,
  cancel: WorkOrderStatus.CANCELLED,
  reopen: WorkOrderStatus.REOPENED,
};

for (const [action, status] of Object.entries(actions)) {
  workOrdersRouter.post(
    `/:workOrderId/${action}`,
    staff,
    workOrders.workOrderActionController(status)
  );
}

workOrdersRouter.post("/:workOrderId/close", reviewer, workOrders.closeWorkOrderController);

workOrdersRouter.post("/:workOrderId/assignments", dispatch, assignWorkOrderController);
workOrdersRouter.patch(
  "/:workOrderId/assignments/:assignmentId",
  dispatch,
  updateWorkOrderAssignmentController
);

workOrdersRouter.delete(
  "/:workOrderId/assignments/:assignmentId",
  dispatch,
  removeWorkOrderAssignmentController
);

// Service reports (both URL forms) and reviews.
for (const path of ["reports", "service-reports"]) {
  workOrdersRouter.post(`/:workOrderId/${path}`, technician, reports.createServiceReportController);
  workOrdersRouter.get(`/:workOrderId/${path}`, staff, reports.getServiceReportsController);
}
workOrdersRouter.get(
  "/:workOrderId/reports/:reportId",
  staff,
  reports.getServiceReportByIdController
);
workOrdersRouter.get("/:workOrderId/report.pdf", anyone, extras.downloadReportPdfController);
workOrdersRouter.post("/:workOrderId/reviews", reviewer, reviews.createReviewController);
workOrdersRouter.get("/:workOrderId/reviews", staff, reviews.getReviewHistoryController);

// Evidence.
workOrdersRouter.get("/:workOrderId/attachments", staff, attachments.listAttachmentsController);
workOrdersRouter.post(
  "/:workOrderId/attachments",
  staff,
  uploadFiles,
  attachments.uploadAttachmentsController
);
workOrdersRouter.get(
  "/:workOrderId/attachments/:attachmentId/content",
  staff,
  attachments.downloadAttachmentController
);
workOrdersRouter.delete(
  "/:workOrderId/attachments/:attachmentId",
  authorizeRoles(ROLES.ADMIN, ROLES.TECHNICIAN, ROLES.DISPATCHER),
  attachments.deleteAttachmentController
);

// Parts.
workOrdersRouter.get("/:workOrderId/material-usage", staff, extras.listMaterialUsageController);
workOrdersRouter.post(
  "/:workOrderId/material-usage",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER, ROLES.TECHNICIAN),
  extras.recordMaterialUsageController
);

// Blueprint alias for the audit history.
workOrdersRouter.get(
  "/:workOrderId/audit",
  office,
  (req, _res, next) => {
    req.url = req.url.replace(/\/audit(?=$|\?)/, "/audit-history");
    next("router");
  }
);

export default workOrdersRouter;
