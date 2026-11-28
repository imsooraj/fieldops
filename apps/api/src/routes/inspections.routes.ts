import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { ROLES, STAFF_ROLES } from "../constants/roles.js";

import {
  startInspectionController,
  getInspectionByIdController,
  saveInspectionResultController,
  submitInspectionController,
  listInspectionsController,
  saveInspectionResultsController,
} from "../controllers/inspections.controller.js";

// Mounted under /api/v1/work-orders, which already authenticates; guards are
// listed per route so this router stays safe wherever it is mounted.
const inspectionsRouter = Router();
const technician = [authenticate, authorizeRoles(ROLES.TECHNICIAN)];

inspectionsRouter.get(
  "/:workOrderId/inspections",
  authenticate,
  authorizeRoles(...STAFF_ROLES),
  listInspectionsController
);

inspectionsRouter.put(
  "/:workOrderId/inspection-results",
  technician,
  saveInspectionResultsController
);

// Start an inspection for an assigned work order.
inspectionsRouter.post("/:workOrderId/inspections", technician, startInspectionController);

// Get an inspection and its checklist responses.
inspectionsRouter.get(
  "/:workOrderId/inspections/:inspectionId",
  technician,
  getInspectionByIdController
);

// Save or update a checklist response.
inspectionsRouter.put(
  "/:workOrderId/inspections/:inspectionId/items/:itemId",
  technician,
  saveInspectionResultController
);

// Submit the completed inspection.
inspectionsRouter.post(
  "/:workOrderId/inspections/:inspectionId/submit",
  technician,
  submitInspectionController
);

export default inspectionsRouter;
