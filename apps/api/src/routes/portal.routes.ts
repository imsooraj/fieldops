import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/authorize-roles.middleware.js";
import { ROLES, STAFF_ROLES } from "../constants/roles.js";
import * as portal from "../services/portal.service.js";
import { search } from "../services/search.service.js";
import { serviceRequestSchema } from "../validators/portal.validator.js";
import { handle } from "../utils/handler.js";
import { getAuth, ok, paginationSchema } from "../utils/http.js";

const portalRouter = Router();

portalRouter.use(authenticate, authorizeRoles(ROLES.CUSTOMER));

portalRouter.get(
  "/sites",
  handle(async (_req, res) => ok(res, await portal.getPortalSites(getAuth(res))))
);

portalRouter.post(
  "/service-requests",
  handle(async (req, res) => {
    const input = serviceRequestSchema.parse(req.body);
    ok(res, await portal.createServiceRequest(getAuth(res), input), "Request received", 201);
  })
);

export const searchRouter = Router();

searchRouter.get(
  "/",
  authenticate,
  authorizeRoles(...STAFF_ROLES),
  handle(async (req, res) => {
    const { search: term = "" } = paginationSchema.parse(req.query);
    ok(res, await search(getAuth(res), term));
  })
);

export default portalRouter;
