import "server-only";
import { db } from "../db";
import { hashToken, newToken } from "./tokens";

export const COOKIE = "session";
const IDLE_MS = 8 * 3600_000; // sign out after 8h without activity
const ABSOLUTE_MS = 30 * 24 * 3600_000; // and never later than 30 days after login
const TOUCH_MS = 5 * 60_000;

export async function createSession(userId, { ip, userAgent }) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + ABSOLUTE_MS);
  await db().session.create({
    data: { tokenHash: hashToken(token), userId, ip, userAgent: userAgent?.slice(0, 300), expiresAt },
  });
  return { token, expiresAt };
}

export function cookieValue(token, expiresAt) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secure}`;
}
export function clearedCookie() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function readToken(request) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return v.join("=") || null;
  }
  return null;
}

/**
 * Resolve a raw token to { session, user } or null. Enforces idle and absolute expiry. `touch: false` for
 * automatic requests, which must not count as activity or an open tab would never be signed out.
 */
export async function loadSession(token, { touch = true } = {}) {
  if (!token) return null;
  const session = await db().session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session) return null;
  const now = Date.now();
  if (session.expiresAt.getTime() <= now || session.lastUsedAt.getTime() + IDLE_MS <= now) {
    await db()
      .session.delete({ where: { id: session.id } })
      .catch(() => {});
    return null;
  }
  if (touch && now - session.lastUsedAt.getTime() > TOUCH_MS) {
    await db()
      .session.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } })
      .catch(() => {});
  }
  return session;
}

export const revokeSession = (token) => db().session.deleteMany({ where: { tokenHash: hashToken(token) } });
export const revokeAllSessions = (userId) => db().session.deleteMany({ where: { userId } });
