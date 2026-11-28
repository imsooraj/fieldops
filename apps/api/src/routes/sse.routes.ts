
import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { establishSseConnection } from "../controllers/sse.controller.js";

const router = Router();

router.get("/", authenticate, establishSseConnection);

export default router;
