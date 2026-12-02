// web-push ships ES modules with named exports only.
import { sendNotification } from "web-push";

import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";

// Web Push (VAPID). Delivery is best effort: the in-app inbox is the record.
export const pushPublicKey = (): string | null =>
  process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
    ? process.env.VAPID_PUBLIC_KEY
    : null;

export async function savePushSubscription(
  userId: string,
  input: { endpoint: string; keys: { p256dh: string; auth: string } }
) {
  const data = { userId, p256dh: input.keys.p256dh, auth: input.keys.auth };

  // A browser has one endpoint, so signing in as someone else moves it to them.
  await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: { endpoint: input.endpoint, ...data },
    update: data,
  });
}

export async function deletePushSubscription(userId: string, endpoint: string) {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
}

function describe(payload: Prisma.JsonValue) {
  const value =
    typeof payload === "object" && payload !== null && !Array.isArray(payload) ? payload : {};

  return {
    body: typeof value.message === "string" ? value.message : "You have a new notification",
    url:
      typeof value.workOrderId === "string"
        ? `/app/work-orders/${value.workOrderId}`
        : "/app/notifications",
  };
}

export async function sendPushForNotification(notificationId: string): Promise<number> {
  const publicKey = pushPublicKey();

  if (!publicKey) return 0;

  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
    include: {
      user: { select: { status: true, pushSubscriptions: true } },
    },
  });

  if (!notification || notification.user.status !== "ACTIVE") return 0;

  const message = JSON.stringify({
    title: "SimpliField",
    tag: notification.id,
    ...describe(notification.payload),
  });

  const results = await Promise.all(
    notification.user.pushSubscriptions.map(async (subscription) => {
      try {
        await sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          message,
          {
            vapidDetails: {
              subject: process.env.VAPID_SUBJECT || "mailto:admin@localhost.invalid",
              publicKey,
              privateKey: process.env.VAPID_PRIVATE_KEY!,
            },
            TTL: 24 * 60 * 60,
            timeout: 5000,
          }
        );
        return 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;

        // The browser unsubscribed or the subscription expired.
        if (status === 404 || status === 410) {
          await prisma.pushSubscription.deleteMany({ where: { id: subscription.id } });
        } else {
          console.error(`Web push failed (${status ?? "network error"})`);
        }
        return 0;
      }
    })
  );

  return results.reduce<number>((sum, sent) => sum + sent, 0);
}
