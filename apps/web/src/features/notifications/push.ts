import { api, apiRequest } from "../../lib/api-client";

// Web Push for this browser: alerts arrive even when SimpliField is closed.
export type PushState = "unsupported" | "unconfigured" | "blocked" | "on" | "off";

// Development registers the worker without offline caching, so code changes show.
const WORKER_URL = import.meta.env.PROD ? "/sw.js" : "/sw.js?dev";

export const pushSupported = () =>
  typeof navigator !== "undefined" &&
  "serviceWorker" in navigator &&
  typeof window !== "undefined" &&
  "PushManager" in window &&
  "Notification" in window;

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;

  const registration = await navigator.serviceWorker.getRegistration();

  return (await registration?.pushManager.getSubscription()) ?? null;
}

const publicKey = async () =>
  (await api.get<{ publicKey: string | null }>("/notifications/push")).publicKey;

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (!(await publicKey())) return "unconfigured";
  if (Notification.permission === "denied") return "blocked";

  return Notification.permission === "granted" && (await currentSubscription()) ? "on" : "off";
}

function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64Url.replaceAll("-", "+").replaceAll("_", "/");
  const text = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  const bytes = new Uint8Array(text.length);

  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);

  return bytes;
}

const save = (subscription: PushSubscription) =>
  api.put("/notifications/push/subscription", subscription.toJSON());

export async function enablePush(): Promise<void> {
  const key = await publicKey();

  if (!key) throw new Error("Push notifications are not configured on this server.");

  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error("Notifications were not allowed in this browser.");
  }

  await navigator.serviceWorker.register(WORKER_URL);
  const registration = await navigator.serviceWorker.ready;

  // A subscription made with an older server key would silently stop working.
  await (await registration.pushManager.getSubscription())?.unsubscribe();

  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(key),
  });

  await save(subscription);
}

// Re-links an existing browser subscription to the signed-in user.
export async function syncPush(): Promise<void> {
  if (!pushSupported() || Notification.permission !== "granted") return;

  const subscription = await currentSubscription();

  if (subscription) await save(subscription);
}

// Used when the session has already ended and the server cannot be told.
export async function forgetPushOnThisDevice(): Promise<void> {
  await (await currentSubscription())?.unsubscribe();
}

// Never throws: signing out must not depend on the push service.
export async function disablePush(): Promise<void> {
  try {
    const subscription = await currentSubscription();

    if (!subscription) return;

    await subscription.unsubscribe();
    await apiRequest("/api/v1/notifications/push/subscription", {
      method: "DELETE",
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
  } catch (error) {
    console.error("Unable to turn off push notifications:", error);
  }
}
