import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { ConflictError } from "@/server/errors";
import { pushConfigured } from "@/server/push";
import { rateLimit } from "@/server/rate-limit";
import {
  pushSubscribeSchema,
  pushUnsubscribeSchema,
  subscribePush,
  unsubscribePush,
} from "@/server/modules/notifications";

/** Register this browser for push messages. */
export const PUT = authed(async ({ actor, request }) => {
  if (!pushConfigured()) throw new ConflictError("Push notifications are not set up", "push_unavailable");
  await rateLimit(`push:user:${actor.user.id}`, { limit: 30, windowSeconds: 3600 });
  await subscribePush(actor, await parseJson(request, pushSubscribeSchema));
  return Response.json({ ok: true });
});
export const DELETE = authed(async ({ actor, request }) => {
  await unsubscribePush(actor, await parseJson(request, pushUnsubscribeSchema));
  return Response.json({ ok: true });
});
