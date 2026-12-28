import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { changePassword, changePasswordSchema } from "@/server/modules/auth";

export const POST = authed(async ({ actor, request }) => {
  await changePassword(actor.user, await parseJson(request, changePasswordSchema), {
    ip: actor.ip,
    userAgent: actor.userAgent,
    keepSessionId: actor.session.id,
  });
  return Response.json({ ok: true });
});
