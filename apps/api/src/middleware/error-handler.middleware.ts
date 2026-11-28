import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { z, ZodError } from "zod";

import { AppError } from "../errors/app-error.js";
import { Prisma } from "../generated/prisma/client.js";

function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;

  if (error instanceof ZodError) {
    return new AppError(
      "Invalid request data",
      400,
      "VALIDATION_ERROR",
      z.flattenError(error).fieldErrors as Record<string, string[]>
    );
  }

  if (error instanceof multer.MulterError) {
    return new AppError(error.message, 400, "UPLOAD_REJECTED");
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return new AppError("A record with these details already exists", 409, "DUPLICATE_RECORD");
    }
    if (error.code === "P2034") {
      return new AppError("The record changed while saving. Please retry.", 409, "WRITE_CONFLICT");
    }
  }

  // Errors raised by body parsing and the 404 handler carry an HTTP status.
  const status = (error as { status?: unknown } | null)?.status;

  if (typeof status === "number" && status >= 400 && status < 500) {
    return new AppError(
      status === 404 ? (error as Error).message : "The request could not be processed",
      status,
      status === 404 ? "ROUTE_NOT_FOUND" : "BAD_REQUEST"
    );
  }

  return null;
}

const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const known = toAppError(error);

  if (known) {
    res.status(known.statusCode).json({
      success: false,
      message: known.message,
      code: known.code,
      ...(known.errors && { errors: known.errors }),
    });
    return;
  }

  console.error(JSON.stringify({ level: "error", requestId: res.locals.requestId }), error);

  res.status(500).json({
    success: false,
    message: "Internal server error",
    code: "INTERNAL_SERVER_ERROR",
  });
};

export default errorHandler;
