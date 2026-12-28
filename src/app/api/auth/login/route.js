import { route, parseJson, clientIp } from "@/server/api";
import { login, loginSchema, publicUser } from "@/server/modules/auth";
import { cookieValue } from "@/server/auth/session";

export const POST = route(async ({ request }) => {
  const input = await parseJson(request, loginSchema);
  const { user, session } = await login(input, {
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent"),
  });
  const res = Response.json({ user: publicUser(user) });
  res.headers.append("Set-Cookie", cookieValue(session.token, session.expiresAt));
  res.headers.set("Cache-Control", "no-store");
  return res;
});
