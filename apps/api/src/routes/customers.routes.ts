import { Router, type RequestHandler } from "express";

import * as controller from "../controllers/customers.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { OFFICE_ROLES, ROLES } from "../constants/roles.js";

const read = authorizeRoles(...OFFICE_ROLES);
const write = authorizeRoles(ROLES.ADMIN, ROLES.DISPATCHER);

function resource(
  list: RequestHandler,
  get: RequestHandler,
  create: RequestHandler,
  update: RequestHandler,
  idParam: string
) {
  const router = Router();

  router.use(authenticate);
  router.get("/", read, list);
  router.post("/", write, create);
  router.get(`/:${idParam}`, read, get);
  router.patch(`/:${idParam}`, write, update);

  return router;
}

const customersRouter = resource(
  controller.getCustomersController,
  controller.getCustomerController,
  controller.createCustomerController,
  controller.updateCustomerController,
  "customerId"
);
customersRouter.post("/:customerId/contacts", write, controller.addContactController);
customersRouter.delete(
  "/:customerId/contacts/:contactId",
  write,
  controller.removeContactController
);

export const sitesRouter = resource(
  controller.getSitesController,
  controller.getSiteController,
  controller.createSiteController,
  controller.updateSiteController,
  "siteId"
);

export const assetsRouter = resource(
  controller.getAssetsController,
  controller.getAssetController,
  controller.createAssetController,
  controller.updateAssetController,
  "assetId"
);

export default customersRouter;
