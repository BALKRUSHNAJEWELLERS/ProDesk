import { authed } from "@/server/guards";
import { clientIp } from "@/server/api";
import { resendVerification } from "@/server/modules/auth";

export const POST = authed(
  async ({ actor, request }) => {
    await resendVerification(actor.user, { ip: clientIp(request) });
    return Response.json({ ok: true });
  },
  { allowPending: true },
);
