import type { Request, Response } from "express";
import { z } from "zod";

import { AppError } from "../errors/app-error.js";
import type { AuthContext } from "../types/auth.types.js";

export function getAuth(res: Response): AuthContext {
  const auth = res.locals.auth;

  if (!auth) {
    throw new AppError("Authentication required", 401, "AUTHENTICATION_REQUIRED");
  }

  return auth;
}

export function uuidParam(req: Request, name: string): string {
  const result = z.string().uuid().safeParse(req.params[name]);

  if (!result.success) {
    throw new AppError(`Invalid ${name}`, 400, "INVALID_ROUTE_PARAM");
  }

  return result.data;
}

export function ok(res: Response, data: unknown, message = "OK", status = 200): void {
  res.status(status).json({ success: true, message, data });
}

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(150).optional(),
});

export function paginationMeta(totalRecords: number, page: number, limit: number) {
  const totalPages = Math.ceil(totalRecords / limit);

  return {
    totalRecords,
    currentPage: page,
    pageSize: limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}
