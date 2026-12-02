import { Router } from "express";

import { prisma } from "../config/database.js";

const healthRouter = Router();

// Liveness: the process is up.
healthRouter.get("/", (_req, res) => {
  res.status(200).json({ success: true, message: "SimpliField API is running" });
});

// Readiness: dependencies are reachable.
healthRouter.get("/ready", async (_req, res) => {
  try {
    const failedJobs = await prisma.outboxEvent.count({ where: { status: "FAILED" } });
    res.status(200).json({ success: true, message: "Ready", failedJobs });
  } catch (error) {
    console.error("Readiness check failed:", error);
    res.status(503).json({ success: false, message: "Database unavailable" });
  }
});

export default healthRouter;
