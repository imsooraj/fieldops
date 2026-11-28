import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";

// One structured log line per request. Query strings are omitted on purpose
// because they can contain search terms or tokens.
function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startTime = Date.now();
  const requestId = randomUUID();

  res.locals.requestId = requestId;
  res.setHeader("X-Request-ID", requestId);

  res.on("finish", () => {
    if (process.env.NODE_ENV === "test") return;

    console.log(
      JSON.stringify({
        level: res.statusCode >= 500 ? "error" : "info",
        requestId,
        method: req.method,
        path: req.originalUrl.split("?")[0],
        status: res.statusCode,
        durationMs: Date.now() - startTime,
      })
    );
  });

  next();
}

export default requestLogger;
