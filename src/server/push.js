import "server-only";
import { sendNotification } from "web-push";
import { env } from "./env";

export const pushConfigured = () => Boolean(env().VAPID_PUBLIC_KEY);
export const pushPublicKey = () => env().VAPID_PUBLIC_KEY ?? null;

// The browser tells us where to send messages, so the address must belong to a real push service. Otherwise
// anyone could make this server send requests to an address of their choice.
const HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)+notify\.windows\.com$/,
  /^([a-z0-9-]+\.)+push\.apple\.com$/,
];
export function isPushEndpoint(value) {
  if (!URL.canParse(value)) return false;
  const u = new URL(value);
  return u.protocol === "https:" && !u.port && !u.username && HOSTS.some((h) => h.test(u.hostname));
}

/** Send one push message. Returns false when the browser no longer accepts messages. Throws on other errors. */
export async function sendPush(sub, payload, { ttlSeconds }) {
  const { VAPID_SUBJECT: subject, VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = env();
  try {
    await sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { TTL: ttlSeconds, timeout: 10_000, vapidDetails: { subject, publicKey, privateKey } },
    );
    return true;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) return false;
    throw new Error(e.statusCode ? `push service answered ${e.statusCode}` : e.message);
  }
}
