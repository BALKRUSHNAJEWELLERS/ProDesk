import "server-only";
import { db } from "../db";
import { logger } from "../logger";
import { deliverMail } from "../mail";
import { sendPush } from "../push";
import { notificationEmail } from "../email-template";
import { categoryOf } from "@/lib/notifications";

const BATCH = 40;
const PARALLEL = 8;
const RETRY_MINUTES = [1, 5, 30, 120]; // after the 1st, 2nd... failure; then give up

/**
 * Claim due deliveries. SKIP LOCKED lets several servers work side by side without sending anything twice, and
 * the claim lapses after 5 minutes, so a delivery is retried if this process stops halfway.
 */
const claim = () => db().$queryRaw`
  UPDATE notification_deliveries
  SET attempts = attempts + 1, "nextAttemptAt" = (now() AT TIME ZONE 'UTC') + interval '5 minutes'
  WHERE id IN (
    SELECT id FROM notification_deliveries
    WHERE status = 'PENDING' AND "nextAttemptAt" <= (now() AT TIME ZONE 'UTC')
    ORDER BY "nextAttemptAt" LIMIT ${BATCH} FOR UPDATE SKIP LOCKED
  )
  RETURNING id`;

/** Why a delivery is no longer wanted, or null. Checked at the last moment, not when it was queued. */
function unwanted(d) {
  const { user } = d.notification;
  const off = user.notificationSetting?.[d.channel === "EMAIL" ? "emailOff" : "pushOff"] ?? [];
  if (d.expiresAt <= new Date()) return "too late";
  if (d.notification.readAt) return "already read";
  if (user.status !== "ACTIVE") return "account not active";
  if (off.includes(categoryOf(d.notification.type))) return "switched off";
  return null;
}

async function send(d) {
  const n = d.notification;
  if (d.channel === "EMAIL") {
    await deliverMail(notificationEmail(n.user, n));
    return true;
  }
  return sendPush(
    d.subscription,
    { id: n.id, title: n.title, body: n.body ?? "", url: n.link ?? "/" },
    { ttlSeconds: Math.max(60, Math.floor((d.expiresAt - Date.now()) / 1000)) },
  );
}

async function handle(d) {
  const finish = (data) => db().notificationDelivery.updateMany({ where: { id: d.id }, data });
  const reason = unwanted(d);
  if (reason) return finish({ status: "SKIPPED", lastError: reason });
  try {
    if (await send(d)) return finish({ status: "SENT", sentAt: new Date(), lastError: null });
    // The browser withdrew its permission: forget the device (this row goes with it)
    await db().pushSubscription.deleteMany({ where: { id: d.subscriptionId } });
  } catch (err) {
    const wait = RETRY_MINUTES[d.attempts - 1];
    logger.warn("delivery failed", { deliveryId: d.id, channel: d.channel, attempts: d.attempts, err });
    await finish({
      status: wait ? "PENDING" : "FAILED",
      lastError: String(err.message).slice(0, 300),
      ...(wait && { nextAttemptAt: new Date(Date.now() + wait * 60_000) }),
    });
  }
}

/** Send everything that is due. Returns how many deliveries were handled. */
export async function deliverDue() {
  let total = 0;
  for (let round = 0; round < 25; round++) {
    const ids = (await claim()).map((r) => r.id);
    if (!ids.length) break;
    const rows = await db().notificationDelivery.findMany({
      where: { id: { in: ids } },
      include: {
        subscription: true,
        notification: {
          include: {
            user: { select: { name: true, email: true, status: true, notificationSetting: true } },
          },
        },
      },
    });
    for (let i = 0; i < rows.length; i += PARALLEL)
      await Promise.all(rows.slice(i, i + PARALLEL).map(handle));
    total += rows.length;
    if (ids.length < BATCH) break;
  }
  return total;
}
