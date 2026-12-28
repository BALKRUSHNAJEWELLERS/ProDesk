import { z } from "zod";
import { authed } from "@/server/guards";
import { markRead } from "@/server/modules/notifications";

export const PATCH = authed(async ({ actor, params }) => {
  await markRead(actor, z.uuid().parse(params.id));
  return Response.json({ ok: true });
});
