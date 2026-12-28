import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "../db";
import { logger } from "../logger";
import { NotFoundError } from "../errors";
import { pageArgs, toPage } from "../api";
import { mailConfigured } from "../mail";
import { isPushEndpoint, pushConfigured, pushPublicKey } from "../push";
import { CATEGORY_IDS, categoryOf, DEFAULT_REMINDERS, REMINDER_CHOICES } from "@/lib/notifications";

const HOUR = 3600_000;
const EMAIL_LIFE = 48 * HOUR;
const PUSH_LIFE = 12 * HOUR;
// People often answer a message within minutes; the email is dropped if it was read in the app by then
const EMAIL_DELAY = { messages: 5 * 60_000 };
const MAX_DEVICES = 10;

const RECIPIENT = {
  id: true,
  notificationSetting: true,
  pushSubscriptions: { select: { id: true } },
};
const recipients = (ids) =>
  db().user.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: RECIPIENT });

/** The emails and pushes one person should get for a message, according to their settings. */
function plan(user, { type, expiresAt }) {
  const category = categoryOf(type);
  const now = Date.now();
  const until = (life) => new Date(Math.min(now + life, expiresAt ? +expiresAt : Infinity));
  const wants = (key) => !user.notificationSetting?.[key].includes(category);
  return {
    push:
      pushConfigured() && wants("pushOff")
        ? user.pushSubscriptions.map((s) => ({
            channel: "PUSH",
            subscriptionId: s.id,
            expiresAt: until(PUSH_LIFE),
          }))
        : [],
    email:
      mailConfigured() && wants("emailOff")
        ? [
            {
              channel: "EMAIL",
              nextAttemptAt: new Date(now + (EMAIL_DELAY[category] ?? 0)),
              expiresAt: until(EMAIL_LIFE),
            },
          ]
        : [],
  };
}

async function create(userId, message) {
  const [user] = await recipients([userId]);
  if (!user) return null;
  const { type, title, body, link, dedupeKey, coalesce } = message;
  const { email, push } = plan(user, message);
  if (coalesce) {
    // Ten messages in a row are one unread notification and one email, but each may alert the device
    const same = await db().notification.findFirst({
      where: { userId, type, link, readAt: null },
      select: { id: true },
    });
    if (same)
      return db().notification.update({
        where: { id: same.id },
        data: { title, body, createdAt: new Date(), deliveries: { create: push } },
      });
  }
  return db().notification.create({
    data: { userId, type, title, body, link, dedupeKey, deliveries: { create: [...email, ...push] } },
  });
}

/**
 * Tell one person something. Creates the in-app notification and queues email and push according to their
 * settings; the background runner sends those. Never throws: what it reports has already happened, and must not
 * look like a failure. `dedupeKey` makes repeated calls create only one.
 */
export async function notify(userId, message) {
  try {
    return await create(userId, message);
  } catch (err) {
    if (err.code === "P2002" && message.dedupeKey) return null;
    logger.error("notification could not be created", { err, type: message.type });
    return null;
  }
}

/** The same message to several people, in a fixed number of queries. */
export async function notifyMany(userIds, message) {
  const { type, title, body, link } = message;
  try {
    const users = await recipients([...new Set(userIds)]);
    if (!users.length) return;
    const rows = users.map((u) => ({ id: randomUUID(), userId: u.id, type, title, body, link }));
    const deliveries = users.flatMap((u, i) => {
      const { email, push } = plan(u, message);
      return [...email, ...push].map((d) => ({ ...d, notificationId: rows[i].id }));
    });
    await db().$transaction([
      db().notification.createMany({ data: rows }),
      db().notificationDelivery.createMany({ data: deliveries }),
    ]);
  } catch (err) {
    logger.error("notifications could not be created", { err, type });
  }
}

// ---- Reading ----
export const notificationFilter = z.object({ unread: z.enum(["1", "true"]).optional() });
const VIEW = { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true };

export async function listNotifications(actor, f, page) {
  const where = { userId: actor.user.id, ...(f.unread && { readAt: null }) };
  const [rows, unreadCount] = await Promise.all([
    db().notification.findMany({
      where,
      select: VIEW,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      ...pageArgs(page),
    }),
    db().notification.count({ where: { userId: actor.user.id, readAt: null } }),
  ]);
  return { ...toPage(rows, page.limit), unreadCount };
}
/** What the bell needs: how many are unread and the newest few. */
export async function notificationSummary(actor) {
  const { items, unreadCount } = await listNotifications(actor, { unread: "1" }, { limit: 5 });
  return { unreadCount, items };
}
export async function markRead(actor, id) {
  const { count } = await db().notification.updateMany({
    where: { id, userId: actor.user.id, readAt: null },
    data: { readAt: new Date() },
  });
  if (!count && !(await db().notification.findFirst({ where: { id, userId: actor.user.id } })))
    throw new NotFoundError("Notification not found");
}
export const markAllRead = (actor) =>
  db().notification.updateMany({
    where: { userId: actor.user.id, readAt: null },
    data: { readAt: new Date() },
  });

// ---- Personal settings ----
const categories = z.array(z.enum(CATEGORY_IDS)).max(CATEGORY_IDS.length);
const LEADS = REMINDER_CHOICES.map(([m]) => m);
export const settingsSchema = z.object({
  emailOff: categories,
  pushOff: categories,
  reminderMinutes: z
    .array(z.number().refine((m) => LEADS.includes(m), "Choose one of the listed times"))
    .max(LEADS.length),
});
export async function getSettings(actor) {
  const s = await db().notificationSetting.findUnique({ where: { userId: actor.user.id } });
  return {
    emailOff: s?.emailOff ?? [],
    pushOff: s?.pushOff ?? [],
    reminderMinutes: s?.reminderMinutes ?? DEFAULT_REMINDERS,
    channels: { email: mailConfigured(), push: pushConfigured() },
  };
}
export async function saveSettings(actor, input) {
  const data = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, [...new Set(v)]]));
  await db().notificationSetting.upsert({
    where: { userId: actor.user.id },
    create: { userId: actor.user.id, ...data },
    update: data,
  });
  return getSettings(actor);
}

// ---- Push devices ----
const endpoint = z.string().max(1000).refine(isPushEndpoint, "Not a known push service");
const key = z
  .string()
  .regex(/^[\w-]+=*$/)
  .max(200);
export const pushStatusSchema = z.object({ endpoint: endpoint.nullable().optional() });
export const pushSubscribeSchema = z.object({ endpoint, keys: z.object({ p256dh: key, auth: key }) });
export const pushUnsubscribeSchema = z.object({ endpoint });

/** Is push available, and does this browser's subscription belong to the person signed in now? */
export async function pushStatus(actor, input) {
  const mine = input.endpoint
    ? await db().pushSubscription.count({ where: { endpoint: input.endpoint, userId: actor.user.id } })
    : 0;
  return {
    userId: actor.user.id,
    configured: pushConfigured(),
    publicKey: pushPublicKey(),
    mine: mine > 0,
  };
}
export async function subscribePush(actor, input) {
  const userId = actor.user.id;
  const row = { p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: actor.userAgent?.slice(0, 300) };
  await db().$transaction(async (tx) => {
    // A shared computer: remove the previous person's subscription together with anything queued for it
    await tx.pushSubscription.deleteMany({ where: { endpoint: input.endpoint, userId: { not: userId } } });
    await tx.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: { endpoint: input.endpoint, userId, ...row },
      update: row,
    });
    const old = await tx.pushSubscription.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip: MAX_DEVICES,
      select: { id: true },
    });
    if (old.length) await tx.pushSubscription.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  });
}
export const unsubscribePush = (actor, input) =>
  db().pushSubscription.deleteMany({ where: { endpoint: input.endpoint, userId: actor.user.id } });
