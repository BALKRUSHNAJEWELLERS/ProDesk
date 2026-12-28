import { route, parseJson, clientIp } from "@/server/api";
import { forgotPassword, forgotSchema } from "@/server/modules/auth";

export const POST = route(async ({ request }) => {
  await forgotPassword(await parseJson(request, forgotSchema), {
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent"),
  });
  return Response.json({ ok: true, message: "If that email is registered, a reset link has been sent." });
});
