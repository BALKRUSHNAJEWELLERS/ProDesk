import { z } from "zod";
import { authed } from "@/server/guards";
import { removeTimeOff } from "@/server/modules/availability";

export const DELETE = authed(async ({ actor, params }) => {
  await removeTimeOff(actor, z.uuid().parse(params.id));
  return Response.json({ ok: true });
});
