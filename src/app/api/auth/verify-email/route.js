import { route, parseJson, clientIp } from "@/server/api";
import { verifyEmail, tokenSchema, publicUser } from "@/server/modules/auth";

export const POST = route(async ({ request }) => {
  const { token } = await parseJson(request, tokenSchema);
  const user = await verifyEmail(token, {
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent"),
  });
  return Response.json({ user: publicUser(user) });
});
