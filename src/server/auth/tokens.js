import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "../db";

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (t) => createHash("sha256").update(t).digest("hex");

/** Create a single-use token (email verification / password reset). Returns the raw token (shown once). */
export async function createAuthToken(userId, type, ttlMinutes) {
  const raw = newToken();
  await db().authToken.create({
    data: { userId, type, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + ttlMinutes * 60_000) },
  });
  return raw;
}

/** Atomically consume a token. Returns the userId, or null if invalid/expired/used. */
export async function consumeAuthToken(raw, type) {
  const tokenHash = hashToken(raw);
  const { count } = await db().authToken.updateMany({
    where: { tokenHash, type, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (count !== 1) return null;
  return (await db().authToken.findUnique({ where: { tokenHash } })).userId;
}
