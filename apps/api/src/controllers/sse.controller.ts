
import type {
  Request,
  Response,
  NextFunction,
} from "express";

import {
  addSseClient,
  addStaffConnection,
  removeSseClient,
} from "../services/sse.service.js";

const HEARTBEAT_INTERVAL = 25_000;

export function establishSseConnection(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  try {
    const userId = res.locals.auth?.userId;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    // SSE response headers
    res.status(200);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");

    res.flushHeaders();

    // Register this browser connection
    addSseClient(userId, res);

    if (res.locals.auth && res.locals.auth.role !== "CUSTOMER") {
      addStaffConnection(res.locals.auth.organizationId, res);
    }

    // Tell the browser that the connection is established
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        message: "SimpliField real-time connection established",
      })}\n\n`
    );

    // Keep the connection alive
    const heartbeat = setInterval(() => {
      try {
        if (!res.writableEnded) {
          res.write(": heartbeat\n\n");
        }
      } catch (error) {
        console.error("SSE heartbeat failed:", error);
        clearInterval(heartbeat);
        removeSseClient(userId, res);
      }
    }, HEARTBEAT_INTERVAL);

    // Clean up when the browser disconnects
    res.on("close", () => {
      try {
        clearInterval(heartbeat);
        removeSseClient(userId, res);
      } catch (error) {
        console.error("SSE cleanup failed:", error);
      }
    });
  } catch (error) {
    console.error("Failed to establish SSE connection:", error);

    if (!res.headersSent) {
      next(error);
    } else {
      res.end();
    }
  }
}
