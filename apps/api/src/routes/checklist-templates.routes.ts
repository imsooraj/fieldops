
import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { ROLES, STAFF_ROLES } from "../constants/roles.js";

import {
  createChecklistTemplateController,
  archiveChecklistTemplateController,
  getChecklistTemplatesController,
  getChecklistTemplateByIdController,
  addChecklistItemController,
  publishChecklistTemplateController,
  createChecklistTemplateVersionController,
  updateChecklistItemController,
  reorderChecklistItemsController,
} from "../controllers/checklist-templates.controller.js";

const checklistTemplatesRouter = Router();

// All checklist-template routes require authentication.
checklistTemplatesRouter.use(authenticate);

// List templates.
checklistTemplatesRouter.get(
  "/",
  authorizeRoles(...STAFF_ROLES),
  getChecklistTemplatesController
);

// Create template.
checklistTemplatesRouter.post(
  "/",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  createChecklistTemplateController
);

// Get template details.
checklistTemplatesRouter.get(
  "/:templateId",
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.MANAGER,
    ROLES.DISPATCHER
  ),
  getChecklistTemplateByIdController
);

// Create a new version from a published template.
checklistTemplatesRouter.post(
  "/:templateId/versions",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  createChecklistTemplateVersionController
);

// Publish a draft template.
checklistTemplatesRouter.patch(
  "/:templateId/publish",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  publishChecklistTemplateController
);

// Retire a template so it can no longer be used for new inspections.
checklistTemplatesRouter.patch(
  "/:templateId/archive",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  archiveChecklistTemplateController
);

// Add an item to a draft template.
checklistTemplatesRouter.post(
  "/:templateId/items",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  addChecklistItemController
);

// Reorder items. Keep this before the :itemId route.
checklistTemplatesRouter.patch(
  "/:templateId/items/reorder",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  reorderChecklistItemsController
);

// Update an item in a draft template.
checklistTemplatesRouter.patch(
  "/:templateId/items/:itemId",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  updateChecklistItemController
);

export default checklistTemplatesRouter;
