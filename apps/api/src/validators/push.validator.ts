import { z } from "zod";

/*
 * The server later sends requests to this address, so only the browser vendors'
 * push services are accepted. Anything else would let a user aim the server at
 * internal hosts.
 */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
];

const endpoint = z
  .string()
  .url()
  .max(1000)
  .refine((value) => {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      PUSH_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
    );
  }, "Unsupported push service");

export const pushSubscriptionSchema = z.object({
  endpoint,
  keys: z.object({
    p256dh: z.string().min(40).max(200),
    auth: z.string().min(8).max(100),
  }),
});

export const pushUnsubscribeSchema = z.object({ endpoint: z.string().url().max(1000) });
