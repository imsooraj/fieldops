import type { Request, Response } from "express";

import { AppError } from "../errors/app-error.js";
import type { Prisma } from "../generated/prisma/client.js";
import { executeIdempotent } from "../services/idempotency.service.js";
import { getAuth } from "./http.js";

interface IdempotentResponseInput {
  payload: unknown;
  message: string;
  status?: number;
  required?: boolean;
  isolationLevel?: Prisma.TransactionIsolationLevel;
  operation: (tx?: Prisma.TransactionClient) => Promise<unknown>;
}

/*
 * Runs a retryable operation. With an Idempotency-Key header the operation and
 * the stored response commit together, so a retry replays the first result.
 */
export async function respondIdempotent(
  req: Request,
  res: Response,
  input: IdempotentResponseInput
): Promise<void> {
  const auth = getAuth(res);
  const key = req.get("Idempotency-Key");
  const status = input.status ?? 200;

  if (!key && !input.required) {
    const data = await input.operation();
    res.status(status).json({ success: true, message: input.message, data });
    return;
  }

  if (!key || key.length < 8 || key.length > 128) {
    throw new AppError("A valid Idempotency-Key header is required", 400, "INVALID_IDEMPOTENCY_KEY");
  }

  const result = await executeIdempotent({
    key,
    organizationId: auth.organizationId,
    userId: auth.userId,
    method: req.method,
    endpoint: req.baseUrl + req.path,
    payload: input.payload,
    isolationLevel: input.isolationLevel,
    operation: async (tx) => ({
      statusCode: status,
      body: JSON.parse(
        JSON.stringify({ success: true, message: input.message, data: await input.operation(tx) })
      ) as Prisma.InputJsonValue,
    }),
  });

  res.setHeader("Idempotency-Replayed", String(result.replayed));
  res.status(result.statusCode).json(result.body);
}
