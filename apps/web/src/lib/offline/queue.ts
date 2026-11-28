import { ApiError, apiRequest } from "../api-client";
import { idb, offlineSupported } from "./db";

export type QueuedOperation = {
  // Also sent as the Idempotency-Key, so a replay cannot apply twice.
  id: string;
  method: "POST" | "PUT";
  path: string;
  body?: unknown;
  label: string;
  createdAt: number;
  attempts: number;
  status: "pending" | "failed";
  error?: string;
};

const MAX_ATTEMPTS = 5;
const listeners = new Set<() => void>();

export function subscribeToQueue(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const changed = () => listeners.forEach((listener) => listener());

export async function listQueue(): Promise<QueuedOperation[]> {
  if (!offlineSupported()) return [];
  const items = await idb.all<QueuedOperation>("queue");
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

const perform = (operation: Pick<QueuedOperation, "id" | "method" | "path" | "body">) =>
  apiRequest(`/api/v1${operation.path}`, {
    method: operation.method,
    body: operation.body === undefined ? undefined : JSON.stringify(operation.body),
    headers: { "Idempotency-Key": operation.id },
  });

// Sends now when possible; otherwise keeps the operation for later.
export async function sendOrQueue(
  input: Pick<QueuedOperation, "method" | "path" | "body" | "label">
): Promise<{ queued: boolean }> {
  const operation: QueuedOperation = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    attempts: 0,
    status: "pending",
  };

  // Preserve ordering: never overtake operations that are still waiting.
  const waiting = (await listQueue()).some((item) => item.status === "pending");

  if (navigator.onLine && !waiting) {
    try {
      await perform(operation);
      return { queued: false };
    } catch (error) {
      // The server answered: surface the problem to the user now.
      if (error instanceof ApiError && error.status < 500) throw error;
    }
  }

  if (!offlineSupported()) throw new Error("You are offline. Try again when connected.");

  await idb.put("queue", operation);
  changed();
  if (navigator.onLine) void flushQueue();

  return { queued: true };
}

let flushing: Promise<number> | undefined;

// Returns the number of operations that reached the server.
export function flushQueue(): Promise<number> {
  flushing ??= (async () => {
    let synced = 0;

    for (const operation of await listQueue()) {
      if (operation.status !== "pending") continue;

      try {
        await perform(operation);
        await idb.delete("queue", operation.id);
        synced += 1;
      } catch (error) {
        const rejected = error instanceof ApiError && error.status < 500 && error.status !== 401;
        const attempts = operation.attempts + 1;

        await idb.put("queue", {
          ...operation,
          attempts,
          // A rejection is a conflict for the user to resolve; never overwrite.
          status: rejected || attempts >= MAX_ATTEMPTS ? "failed" : "pending",
          error: error instanceof Error ? error.message : "Sync failed",
        });

        // Server or network unavailable: stop and retry later.
        if (!rejected) break;
      }
    }

    changed();
    return synced;
  })().finally(() => {
    flushing = undefined;
  });

  return flushing;
}

export async function retryOperation(operation: QueuedOperation) {
  await idb.put("queue", { ...operation, status: "pending", attempts: 0, error: undefined });
  changed();
  await flushQueue();
}

export async function discardOperation(id: string) {
  await idb.delete("queue", id);
  changed();
}
