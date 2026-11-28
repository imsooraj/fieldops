import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";

// Join an existing transaction, or start one.
export function inTransaction<T>(
  tx: Prisma.TransactionClient | undefined,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { isolationLevel?: Prisma.TransactionIsolationLevel }
): Promise<T> {
  return tx ? run(tx) : prisma.$transaction(run, options);
}
