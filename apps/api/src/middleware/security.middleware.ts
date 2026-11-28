import type { RequestHandler } from "express";
import rateLimit from "express-rate-limit";

export const allowedOrigin = process.env.WEB_ORIGIN || "http://localhost:5173";

export const cors: RequestHandler = (req, res, next) => {
  const origin = req.headers.origin;

  res.setHeader("Vary", "Origin");

  if (origin === allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Organization-ID, Idempotency-Key"
    );
    res.setHeader("Access-Control-Expose-Headers", "Idempotency-Replayed, X-Request-ID");
  }

  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }

  next();
};

/*
 * CSRF defence for cookie-authenticated requests. Browsers always attach
 * Origin to cross-site state-changing requests, so a foreign value is refused.
 * (The session cookie is also SameSite=Lax.)
 */
export const verifyOrigin: RequestHandler = (req, res, next) => {
  const safeMethod = ["GET", "HEAD", "OPTIONS"].includes(req.method);
  const origin = req.headers.origin;

  if (!safeMethod && origin && origin !== allowedOrigin) {
    res.status(403).json({
      success: false,
      message: "Request origin is not allowed",
      code: "ORIGIN_NOT_ALLOWED",
    });
    return;
  }

  next();
};

const limiter = (limit: number, windowMinutes: number) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === "test" || process.env.DISABLE_RATE_LIMIT === "true",
    message: {
      success: false,
      message: "Too many requests. Please try again later.",
      code: "RATE_LIMITED",
    },
  });

export const apiRateLimit = limiter(1000, 5);
export const credentialRateLimit = limiter(30, 15);
