import "server-only";
import { db } from "../db";
import { AppError, NotFoundError, ValidationError } from "../errors";
import { notify, notifyMany } from "./notifications";
import { assertRoom } from "./plan-limits";

/** Extra `where` for ClientRecord so members limited to assigned clients only see theirs. */
export const clientScope = (ctx) =>
  ctx.membership.restrictToAssigned ? { assignments: { some: { userId: ctx.user.id } } } : {};

/** Load a client record in the caller's workspace (and visible to them) or 404. */
export async function requireClient(ctx, id) {
  const rec = await ctx.db.clientRecord.findFirst({ where: { id, ...clientScope(ctx) } });
  if (!rec) throw new NotFoundError("Client not found");
  return rec;
}

/** Validate that a user id belongs to the workspace (guards against foreign ids in payloads). */
export async function requireMember(ctx, userId) {
  const m = await db().membership.findUnique({
    where: { userId_workspaceId: { userId, workspaceId: ctx.workspaceId } },
  });
  if (!m) throw new ValidationError([{ path: "assigneeId", message: "Not a member of this workspace" }]);
  return m;
}

export const logActivity = (ctx, { verb, entityType, entityId, clientRecordId, summary }) =>
  ctx.db.activityLog.create({
    data: { actorId: ctx.user.id, verb, entityType, entityId, clientRecordId, summary },
  });

export { notify };

export const slugify = (s) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "pro";

/** Ids of users who should be told about activity in a workspace (owners and managers). */
export async function workspaceManagers(workspaceId) {
  const rows = await db().membership.findMany({
    where: { workspaceId, role: { in: ["OWNER", "MANAGER"] } },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

/** Tell every active administrator. */
export async function notifyAdmins(message) {
  const admins = await db().user.findMany({
    where: { role: "SUPER_ADMIN", status: "ACTIVE" },
    select: { id: true },
  });
  await notifyMany(
    admins.map((a) => a.id),
    message,
  );
}

/**
 * Serialise calendar writes for one person until the transaction ends, so two simultaneous bookings cannot
 * both pass the overlap check. Lock order everywhere: request row first, then calendar.
 */
export const lockCalendar = (tx, userId) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"calendar:" + userId}, 0))`;

/** Throws 409 if the person already has a scheduled appointment in this period. Call after lockCalendar. */
export async function assertFree(tx, { assigneeId, startsAt, endsAt, exceptId }) {
  const clash = await tx.appointment.findFirst({
    where: {
      assigneeId,
      status: "SCHEDULED",
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      ...(exceptId && { id: { not: exceptId } }),
    },
    select: { id: true },
  });
  if (clash)
    throw new AppError("There is already an appointment at this time. Choose another time.", {
      status: 409,
      code: "slot_taken",
      details: [{ path: "startsAt", message: "There is already an appointment at this time" }],
    });
}

/**
 * Find, reactivate or create the workspace's record for a client account. `checkPlan`: set it when the practice
 * is adding the client. When the client decides (picks a response), the practice's plan must not stop them.
 */
export async function ensureClientRecord(
  tx,
  { workspaceId, clientUser, createdById, assignToUserId, checkPlan },
) {
  const existing = await tx.clientRecord.findUnique({
    where: { workspaceId_clientUserId: { workspaceId, clientUserId: clientUser.id } },
  });
  if (checkPlan && existing?.status !== "ACTIVE") await assertRoom(tx, workspaceId, "clients");
  if (existing)
    return existing.status === "ACTIVE"
      ? existing
      : tx.clientRecord.update({ where: { id: existing.id }, data: { status: "ACTIVE" } });
  return tx.clientRecord.create({
    data: {
      workspaceId,
      clientUserId: clientUser.id,
      displayName: clientUser.name,
      email: clientUser.email,
      createdById,
      ...(assignToUserId && { assignments: { create: { userId: assignToUserId, workspaceId } } }),
    },
  });
}

/** Notify every owner and manager of a workspace. */
export async function notifyWorkspace(workspaceId, message) {
  await notifyMany(await workspaceManagers(workspaceId), message);
}

/** Tell the practice about a booking: owners, managers and the person it is with, except whoever did it. */
export async function notifyPractice(workspaceId, assigneeId, message, exceptUserId) {
  const members = await db().membership.findMany({
    where: { workspaceId, OR: [{ role: { in: ["OWNER", "MANAGER"] } }, { userId: assigneeId ?? "" }] },
    select: { userId: true },
  });
  await notifyMany(
    members.map((m) => m.userId).filter((id) => id !== exceptUserId),
    message,
  );
}

/** Names for a set of user ids, e.g. authors and assignees that have no relation in the schema. */
export async function userNames(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const rows = await db().user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
  return Object.fromEntries(rows.map((u) => [u.id, u.name]));
}

/** Members limited to assigned clients see tasks and appointments that are theirs or their clients'. */
export const workScope = (ctx) =>
  ctx.membership.restrictToAssigned
    ? { OR: [{ assigneeId: ctx.user.id }, { clientRecord: clientScope(ctx) }] }
    : {};
/** The same limit for rows that only hang off a client. */
export const recordScope = (ctx) =>
  ctx.membership.restrictToAssigned ? { clientRecord: clientScope(ctx) } : {};
/** Marketplace enquiries: new ones are open to everyone, agreed ones follow the client's assignment. */
export const enquiryScope = (ctx) =>
  ctx.membership.restrictToAssigned
    ? { OR: [{ clientRecordId: null }, { clientRecord: clientScope(ctx) }] }
    : {};

/** Document requests that wait for the client: nothing sent yet, or what was sent was rejected. */
export const awaitingClient = {
  OR: [
    { status: "OPEN" },
    { status: "FULFILLED", fulfilledBy: { is: { reviewStatus: "REJECTED", deletedAt: null } } },
  ],
};

/**
 * Create something whose id the app chose. A request repeated after a lost answer finds the first result
 * instead of creating it again. `find` is empty when no id was sent.
 */
export async function createOnce(find, create) {
  const before = find && (await find());
  if (before) return before;
  try {
    return await create();
  } catch (e) {
    const winner = find && e.code === "P2002" && (await find()); // the first request finished just now
    if (winner) return winner;
    throw e;
  }
}
