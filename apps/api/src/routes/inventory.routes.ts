
import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { ROLES } from "../constants/roles.js";

import {
  createInventoryItemController,
  updateInventoryItemController,
  getInventoryItemsController,
  getInventoryItemByIdController,
  receiveStockController,
  adjustStockController,
  consumeStockController,
  returnStockController,
  getLowStockInventoryItemsController,
  getInventoryTransactionsController,
} from "../controllers/inventory.controller.js";

const inventoryRouter = Router();

// All inventory endpoints require authentication.
inventoryRouter.use(authenticate);

// ======================================================
// INVENTORY ITEMS
// ======================================================

// List inventory items.
inventoryRouter.get(
  "/",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER, ROLES.DISPATCHER, ROLES.TECHNICIAN),
  getInventoryItemsController
);

inventoryRouter.get(
  "/low-stock",
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.MANAGER,
    ROLES.DISPATCHER,
    ROLES.TECHNICIAN
  ),
  getLowStockInventoryItemsController
);

// Create inventory item.
inventoryRouter.post(
  "/",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  createInventoryItemController
);

// Update inventory item.
inventoryRouter.patch(
  "/:inventoryItemId",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  updateInventoryItemController
);

// Get inventory item details.
inventoryRouter.get(
  "/:inventoryItemId",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER, ROLES.DISPATCHER, ROLES.TECHNICIAN),
  getInventoryItemByIdController
);

// ======================================================
// STOCK OPERATIONS
// ======================================================

// Receive new stock.
inventoryRouter.post(
  "/:inventoryItemId/receive",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  receiveStockController
);

// Manually adjust stock.
inventoryRouter.post(
  "/:inventoryItemId/adjust",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER),
  adjustStockController
);

// Consume stock for a work order.
inventoryRouter.post(
  "/:inventoryItemId/consume",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER, ROLES.DISPATCHER, ROLES.TECHNICIAN),
  consumeStockController
);

// Return unused stock from a work order.
inventoryRouter.post(
  "/:inventoryItemId/return",
  authorizeRoles(ROLES.ADMIN, ROLES.MANAGER, ROLES.DISPATCHER, ROLES.TECHNICIAN),
  returnStockController
);

inventoryRouter.get(
  "/:inventoryItemId/transactions",
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.MANAGER,
    ROLES.DISPATCHER,
    ROLES.TECHNICIAN
  ),
  getInventoryTransactionsController
);

export default inventoryRouter;
