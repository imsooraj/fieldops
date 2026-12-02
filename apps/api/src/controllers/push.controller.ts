import * as push from "../services/push.service.js";
import { handle } from "../utils/handler.js";
import { getAuth, ok } from "../utils/http.js";
import { pushSubscriptionSchema, pushUnsubscribeSchema } from "../validators/push.validator.js";

export const pushConfigController = handle(async (_req, res) => {
  ok(res, { publicKey: push.pushPublicKey() });
});

export const savePushSubscriptionController = handle(async (req, res) => {
  const input = pushSubscriptionSchema.parse(req.body);
  await push.savePushSubscription(getAuth(res).userId, input);
  ok(res, null, "Push notifications enabled");
});

export const deletePushSubscriptionController = handle(async (req, res) => {
  const { endpoint } = pushUnsubscribeSchema.parse(req.body);
  await push.deletePushSubscription(getAuth(res).userId, endpoint);
  ok(res, null, "Push notifications disabled");
});
