import type { Prisma } from "../generated/prisma/client.js";
import type { Role } from "../constants/roles.js";
import { createOutboxEvent } from "./outbox.service.js";

export async function findUserIdsByRole(
  tx: Prisma.TransactionClient,
  organizationId: string,
  roles: Role[]
): Promise<string[]> {
  const members = await tx.membership.findMany({
    where: { organizationId, role: { in: roles }, user: { status: "ACTIVE" } },
    select: { userId: true },
  });

  return members.map((member) => member.userId);
}

// Queued through the outbox so a notification exists only if the change commits.
export async function notifyUsers(
  tx: Prisma.TransactionClient,
  input: {
    userIds: string[];
    type: string;
    message: string;
    data?: Record<string, string | number | null>;
    excludeUserId?: string;
  }
): Promise<void> {
  const recipients = [...new Set(input.userIds)].filter((id) => id !== input.excludeUserId);

  for (const userId of recipients) {
    await createOutboxEvent(tx, {
      eventType: input.type,
      payload: {
        userId,
        notificationType: input.type,
        notificationPayload: { message: input.message, ...input.data },
      },
    });
  }
}

// PostgreSQL delivers this only after commit. Staff clients refetch the job.
export async function broadcastWorkOrderChange(
  tx: Prisma.TransactionClient,
  organizationId: string,
  workOrderId: string
): Promise<void> {
  const payload = JSON.stringify({ kind: "work-order", organizationId, workOrderId });

  await tx.$executeRaw`SELECT pg_notify('fieldops_events', ${payload})`;
}
