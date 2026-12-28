import "server-only";
import { z } from "zod";
import { db } from "../db";
import { rateLimit } from "../rate-limit";
import { ConflictError, NotFoundError } from "../errors";
import { pageArgs, toPage } from "../api";
import { clientScope, notify, requireClient, userNames, workspaceManagers } from "./common";

const body = z.string().trim().min(1).max(5000);
export const conversationCreate = z.object({
  clientRecordId: z.uuid(),
  subject: z.string().trim().max(200).optional(),
  body,
});
export const messageCreate = z.object({ body });
export const readSchema = z.object({ messageId: z.uuid() }); // the newest message on screen
export const activityFilter = z.object({ clientRecordId: z.uuid().optional() });

/** Adds the newest message to each conversation. Prisma's nested `take` would read every message there is. */
async function withLastMessage(conversations) {
  if (!conversations.length) return conversations;
  const rows = await db().$queryRaw`
    SELECT m.* FROM unnest(${conversations.map((c) => c.id)}::text[]) AS c(id)
    CROSS JOIN LATERAL (
      SELECT "conversationId", body, "createdAt", "senderId" FROM messages
      WHERE "conversationId" = c.id ORDER BY "createdAt" DESC, id DESC LIMIT 1
    ) m`;
  const last = new Map(rows.map(({ conversationId, ...m }) => [conversationId, m]));
  return conversations.map((c) => ({ ...c, messages: last.has(c.id) ? [last.get(c.id)] : [] }));
}
const proLink = (id) => `/pro/messages?c=${id}`;
const clientLink = (id) => `/client/messages?c=${id}`;

// ---- Shared by both sides. Callers have already checked access to the conversation. ----
async function post(conversationId, senderId, text) {
  await rateLimit(`msg:user:${senderId}`, { limit: 120, windowSeconds: 3600 });
  return db().$transaction(async (tx) => {
    const m = await tx.message.create({ data: { conversationId, senderId, body: text } });
    await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: m.createdAt } });
    return m;
  });
}

/** Newest page of a conversation, oldest first. `nextCursor` leads to earlier messages. */
async function messagePage(conversationId, page) {
  const rows = await db().message.findMany({
    where: { conversationId },
    include: { sender: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return { items: p.items.reverse(), nextCursor: p.nextCursor };
}

const MANY = 100; // shown as "99+", so there is no point in counting further
/**
 * Unread messages per conversation, up to MANY. Counted are the messages of `from(conversation)`, or without
 * `from` everybody else's.
 */
async function unreadCounts(userId, conversations, from) {
  if (!conversations.length) return {};
  const rows = await db().$queryRaw`
    SELECT c.id, n.count::int AS count
    FROM unnest(${conversations.map((c) => c.id)}::text[], ${conversations.map((c) => from?.(c) ?? null)}::text[])
      AS c(id, sender)
    LEFT JOIN conversation_reads r ON r."conversationId" = c.id AND r."userId" = ${userId}
    CROSS JOIN LATERAL (
      SELECT count(*) FROM (
        SELECT 1 FROM messages m
        WHERE m."conversationId" = c.id
          AND m."createdAt" > COALESCE(r."lastReadAt", '-infinity')
          AND CASE WHEN c.sender IS NULL THEN m."senderId" <> ${userId} ELSE m."senderId" = c.sender END
        LIMIT ${MANY}
      ) x
    ) n`;
  return Object.fromEntries(rows.map((r) => [r.id, r.count]));
}

/** Remember how far someone has read, never moving backwards, and clear the matching notification. */
async function markSeen(userId, conversationId, messageId, link) {
  const m = await db().message.findFirst({ where: { id: messageId, conversationId } });
  if (!m) throw new NotFoundError("Message not found");
  await db().$executeRaw`
    INSERT INTO conversation_reads ("conversationId", "userId", "lastReadAt")
    SELECT "conversationId", ${userId}, "createdAt" FROM messages WHERE id = ${messageId}
    ON CONFLICT ("conversationId", "userId")
    DO UPDATE SET "lastReadAt" = GREATEST(conversation_reads."lastReadAt", EXCLUDED."lastReadAt")`;
  const newer = await db().message.count({
    where: { conversationId, senderId: { not: userId }, createdAt: { gt: m.createdAt } },
  });
  if (!newer)
    await db().notification.updateMany({
      where: { userId, type: "message.received", link, readAt: null },
      data: { readAt: new Date() },
    });
}

// ---- Workspace side ----
const visible = (ctx) => (ctx.membership.restrictToAssigned ? { clientRecord: clientScope(ctx) } : {});

export async function listConversations(ctx, page) {
  const rows = await ctx.db.conversation.findMany({
    where: visible(ctx),
    include: { clientRecord: { select: { displayName: true, clientUserId: true } } },
    orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  // Only the client's messages wait for an answer; a colleague's reply is not "unread"
  const unread = await unreadCounts(
    ctx.user.id,
    p.items.filter((c) => c.clientRecord.clientUserId),
    (c) => c.clientRecord.clientUserId,
  );
  return {
    ...p,
    items: (await withLastMessage(p.items)).map(({ clientRecord, ...c }) => ({
      ...c,
      clientRecord: { displayName: clientRecord.displayName },
      unread: unread[c.id] ?? 0,
    })),
  };
}

export async function requireConversation(ctx, id) {
  const c = await ctx.db.conversation.findFirst({
    where: { id, ...visible(ctx) },
    include: { clientRecord: true },
  });
  if (!c) throw new NotFoundError("Conversation not found");
  return c;
}

const tellClient = (rec, workspaceName, conversationId) =>
  rec.clientUserId &&
  notify(rec.clientUserId, {
    type: "message.received",
    title: `New message from ${workspaceName}`,
    link: clientLink(conversationId),
    coalesce: true,
  });
const nameOf = async (ctx) =>
  (await db().workspace.findUnique({ where: { id: ctx.workspaceId }, select: { name: true } })).name;

export async function startConversation(ctx, { clientRecordId, subject, body: text }) {
  const rec = await requireClient(ctx, clientRecordId);
  if (!rec.clientUserId)
    throw new ConflictError("This client has no account yet, so they cannot receive messages", "no_account");
  const c = await ctx.db.conversation.create({ data: { clientRecordId, subject } });
  const m = await post(c.id, ctx.user.id, text);
  await tellClient(rec, await nameOf(ctx), c.id);
  return { conversation: c, message: m };
}

export async function listMessages(ctx, id, page) {
  await requireConversation(ctx, id);
  return messagePage(id, page);
}

export async function sendMessage(ctx, id, { body: text }) {
  const c = await requireConversation(ctx, id);
  const m = await post(id, ctx.user.id, text);
  await tellClient(c.clientRecord, await nameOf(ctx), id);
  return m;
}

export async function readConversation(ctx, id, { messageId }) {
  await requireConversation(ctx, id);
  await markSeen(ctx.user.id, id, messageId, proLink(id));
}

/** Clients who can be written to: active and with an account. */
export const messageableClients = (ctx) =>
  ctx.db.clientRecord.findMany({
    where: { status: "ACTIVE", clientUserId: { not: null }, ...clientScope(ctx) },
    select: { id: true, displayName: true },
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    take: 1000,
  });

// ---- Client side ----
export async function requireOwnConversation(actor, id) {
  const c = await db().conversation.findFirst({
    where: { id, clientRecord: { clientUserId: actor.user.id } },
    include: { workspace: { select: { name: true } }, clientRecord: { include: { assignments: true } } },
  });
  if (!c) throw new NotFoundError("Conversation not found");
  return c;
}

export async function listOwnConversations(actor, page) {
  const rows = await db().conversation.findMany({
    where: { clientRecord: { clientUserId: actor.user.id } },
    include: { workspace: { select: { name: true } } },
    orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  const unread = await unreadCounts(actor.user.id, p.items);
  return { ...p, items: (await withLastMessage(p.items)).map((c) => ({ ...c, unread: unread[c.id] ?? 0 })) };
}

/** The people looking after this client, or the owners and managers when nobody is assigned. */
async function tellTeam(workspaceId, rec, conversationId) {
  const ids = rec.assignments.length
    ? rec.assignments.map((a) => a.userId)
    : await workspaceManagers(workspaceId);
  for (const id of ids)
    await notify(id, {
      type: "message.received",
      title: `New message from ${rec.displayName}`,
      link: proLink(conversationId),
      coalesce: true,
    });
}

export async function startOwnConversation(actor, { clientRecordId, subject, body: text }) {
  const rec = await db().clientRecord.findFirst({
    where: { id: clientRecordId, clientUserId: actor.user.id, status: "ACTIVE" },
    include: { assignments: true },
  });
  if (!rec) throw new NotFoundError("Professional not found");
  const c = await db().conversation.create({
    data: { workspaceId: rec.workspaceId, clientRecordId, subject },
  });
  const m = await post(c.id, actor.user.id, text);
  await tellTeam(rec.workspaceId, rec, c.id);
  return { conversation: c, message: m };
}

export async function listOwnMessages(actor, id, page) {
  await requireOwnConversation(actor, id);
  return messagePage(id, page);
}

export async function sendOwnMessage(actor, id, { body: text }) {
  const c = await requireOwnConversation(actor, id);
  const m = await post(id, actor.user.id, text);
  await tellTeam(c.workspaceId, c.clientRecord, id);
  return m;
}

export async function readOwnConversation(actor, id, { messageId }) {
  await requireOwnConversation(actor, id);
  await markSeen(actor.user.id, id, messageId, clientLink(id));
}

// ---- Workspace activity feed ----
export async function listActivity(ctx, f, page) {
  const rows = await ctx.db.activityLog.findMany({
    where: {
      ...visible(ctx),
      ...(f.clientRecordId && { clientRecordId: f.clientRecordId }),
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  const names = await userNames(p.items.map((a) => a.actorId));
  return { ...p, items: p.items.map((a) => ({ ...a, actorName: names[a.actorId] ?? null })) };
}
