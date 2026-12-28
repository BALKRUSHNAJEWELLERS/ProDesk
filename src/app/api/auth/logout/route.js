import { route } from "@/server/api";
import { readToken, revokeSession, clearedCookie } from "@/server/auth/session";

export const POST = route(async ({ request }) => {
  const token = readToken(request);
  if (token) await revokeSession(token);
  const res = Response.json({ ok: true });
  res.headers.append("Set-Cookie", clearedCookie());
  return res;
});
