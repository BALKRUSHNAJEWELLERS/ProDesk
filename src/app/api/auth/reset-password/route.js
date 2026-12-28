import { route, parseJson, clientIp } from "@/server/api";
import { resetPassword, resetSchema } from "@/server/modules/auth";

export const POST = route(async ({ request }) => {
  await resetPassword(await parseJson(request, resetSchema), {
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent"),
  });
  return Response.json({ ok: true });
});
