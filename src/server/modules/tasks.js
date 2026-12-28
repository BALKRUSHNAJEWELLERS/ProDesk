import "server-only";
import { z } from "zod";
import { db } from "../db";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { pageArgs, toPage } from "../api";
import { mergeChecklist, patchOf, titles } from "../schema";
import { nextOccurrence } from "@/lib/recurrence";
import {
  createOnce,
  logActivity,
  notify,
  requireClient,
  requireMember,
  userNames,
  workScope,
} from "./common";
import { requireEngagement } from "./engagements";

const STATUS = z.enum(["TODO", "IN_PROGRESS", "WAITING_ON_CLIENT", "DONE"]);
const fields = z.object({
  clientRecordId: z.uuid().nullable().optional(),
  clientServiceId: z.uuid().nullable().optional(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(4000).nullable().optional(),
  status: STATUS.default("TODO"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  dueAt: z.coerce.date().nullable().optional(),
  assigneeId: z.uuid().nullable().optional(),
  clientVisible: z.boolean().default(false),
  notifyClient: z.boolean().default(false),
  checklist: titles(30).default([]),
  recurrence: z.enum(["WEEKLY", "MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"]).nullable().optional(),
  // A calendar date; the last day counts in full, India time
  recurUntil: z.iso
    .date()
    .transform((d) => new Date(`${d}T23:59:59.999+05:30`))
    .nullable()
    .optional(),
});
// `id` is chosen by the app, so that sending the same new task twice (bad connection) creates it once
export const taskCreate = fields.extend({ id: z.uuid().optional() });
// `expectStatus`: what the person saw when they made the change offline
export const taskPatch = patchOf(fields).extend({ expectStatus: STATUS.optional() });
export const taskFilter = z.object({
  status: STATUS.optional(),
  state: z.enum(["open", "overdue"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
  assignee: z.union([z.enum(["me", "none"]), z.uuid()]).optional(),
  clientRecordId: z.uuid().optional(),
  dueBefore: z.coerce.date().optional(),
});

const assigneeWhere = (ctx, a) => (a === "none" ? null : a === "me" ? ctx.user.id : a);

export async function listTasks(ctx, f, page) {
  const done = f.status === "DONE";
  const rows = await ctx.db.task.findMany({
    where: {
      AND: [
        workScope(ctx),
        {
          ...(f.status && { status: f.status }),
          ...(f.priority && { priority: f.priority }),
          ...(f.assignee && { assigneeId: assigneeWhere(ctx, f.assignee) }),
          ...(f.clientRecordId && { clientRecordId: f.clientRecordId }),
          ...((f.dueAfter || f.dueBefore) && {
            dueAt: { ...(f.dueAfter && { gte: f.dueAfter }), ...(f.dueBefore && { lte: f.dueBefore }) },
          }),
        },
        f.state ? { status: { not: "DONE" } } : {},
        f.state === "overdue" ? { dueAt: { lt: new Date() } } : {},
      ],
    },
    include: {
      clientRecord: { select: { displayName: true } },
      workflow: { select: { name: true } },
    },
    orderBy: done
      ? [{ completedAt: "desc" }, { id: "asc" }]
      : [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  const names = await userNames(p.items.map((t) => t.assigneeId));
  return {
    ...p,
    items: p.items.map(({ clientRecord, workflow, ...t }) => ({
      ...t,
      clientName: clientRecord?.displayName ?? null,
      workflowName: workflow?.name ?? null,
      assigneeName: names[t.assigneeId] ?? null,
    })),
  };
}

/** Counts behind the filter tabs. */
export async function taskCounts(ctx) {
  const count = (where) => ctx.db.task.count({ where: { AND: [workScope(ctx), where] } });
  const open = { status: { not: "DONE" } };
  const [all, mine, overdue, waiting] = await Promise.all([
    count(open),
    count({ ...open, assigneeId: ctx.user.id }),
    count({ ...open, dueAt: { lt: new Date() } }),
    count({ status: "WAITING_ON_CLIENT" }),
  ]);
  return { open: all, mine, overdue, waiting };
}

async function validateRefs(ctx, { clientRecordId, clientServiceId, assigneeId }) {
  if (clientRecordId) await requireClient(ctx, clientRecordId);
  if (assigneeId) await requireMember(ctx, assigneeId);
  if (clientServiceId) {
    if (!clientRecordId)
      throw new ValidationError([{ path: "clientServiceId", message: "Choose the client first" }]);
    await requireEngagement(ctx, clientServiceId, clientRecordId);
  }
}

/** Rules that depend on several fields together. `t` is the task as it would be saved. */
function settle(t) {
  if (t.recurrence && !t.dueAt)
    throw new ValidationError([{ path: "dueAt", message: "A repeating task needs a due date" }]);
  if (t.recurrence && t.recurUntil && t.recurUntil < t.dueAt)
    throw new ValidationError([{ path: "recurUntil", message: "Must be on or after the due date" }]);
  if (t.status === "DONE" && t.checklist?.some((i) => !i.done))
    throw new ConflictError("Tick every checklist item before completing this task", "checklist_incomplete");
}

const notifyAssignee = (ctx, t) =>
  t.assigneeId && t.assigneeId !== ctx.user.id
    ? notify(t.assigneeId, { type: "task.assigned", title: `Task assigned: ${t.title}`, link: "/pro/tasks" })
    : null;

export const createTask = (ctx, input) =>
  createOnce(
    input.id && (() => ctx.db.task.findFirst({ where: { id: input.id, createdById: ctx.user.id } })),
    () => insertTask(ctx, input),
  );

async function insertTask(ctx, input) {
  await validateRefs(ctx, input);
  const data = {
    ...input,
    checklist: mergeChecklist(input.checklist),
    recurAnchor: input.recurrence ? input.dueAt : null,
    recurUntil: input.recurrence ? input.recurUntil : null,
    // Without a client there is nobody to show or tell
    ...(!input.clientRecordId && { clientVisible: false, notifyClient: false }),
    createdById: ctx.user.id,
    completedAt: input.status === "DONE" ? new Date() : null,
  };
  if (input.recurrence && input.status === "DONE")
    throw new ValidationError([{ path: "status", message: "A repeating task cannot start as done" }]);
  settle(data);
  const t = await ctx.db.task.create({ data });
  await notifyAssignee(ctx, t);
  await logActivity(ctx, {
    verb: "task.created",
    entityType: "task",
    entityId: t.id,
    clientRecordId: t.clientRecordId,
    summary: `Created task ${t.title}`,
  });
  return t;
}

export async function getTask(ctx, id, client = ctx.db) {
  const t = await client.task.findFirst({ where: { id, ...workScope(ctx) } });
  if (!t) throw new NotFoundError("Task not found");
  return t;
}
/** Lock, then read: two people finishing the same task must not create two follow-ups. */
async function lockTask(ctx, tx, id) {
  await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${id} FOR UPDATE`;
  return getTask(ctx, id, tx);
}

/** The next task of a repeating series, or null when the series has ended. */
async function createNext(tx, t) {
  const dueAt = nextOccurrence(t.recurrence, t.recurAnchor, t.dueAt);
  if (t.recurUntil && dueAt > t.recurUntil) return null;
  if (t.clientRecordId) {
    const rec = await tx.clientRecord.findFirst({
      where: { id: t.clientRecordId },
      select: { status: true },
    });
    if (rec?.status !== "ACTIVE") return null; // no new work for an archived client
  }
  return tx.task.create({
    data: {
      clientRecordId: t.clientRecordId,
      clientServiceId: t.clientServiceId,
      templateId: t.templateId,
      title: t.title,
      description: t.description,
      priority: t.priority,
      assigneeId: t.assigneeId,
      clientVisible: t.clientVisible,
      notifyClient: t.notifyClient,
      checklist: (t.checklist ?? []).map((i) => ({ title: i.title, done: false })),
      dueAt,
      recurrence: t.recurrence,
      recurAnchor: t.recurAnchor,
      recurUntil: t.recurUntil,
      createdById: t.createdById,
    },
  });
}

const STATUS_LABEL = {
  TODO: "To do",
  IN_PROGRESS: "In progress",
  WAITING_ON_CLIENT: "Waiting on client",
  DONE: "Done",
};
/** Someone else moved the task while this change waited on a device without a connection. */
function requireUnchanged(t, { expectStatus, status }) {
  if (!expectStatus || t.status === expectStatus || t.status === status) return;
  throw new ConflictError(
    `Someone changed this task to "${STATUS_LABEL[t.status]}" in the meantime`,
    "changed_elsewhere",
  );
}

export async function updateTask(ctx, id, { expectStatus, ...input }) {
  const { before, after, next } = await ctx.db.$transaction(async (tx) => {
    const t = await lockTask(ctx, tx, id);
    requireUnchanged(t, { expectStatus, status: input.status });
    const movesClient = input.clientRecordId !== undefined && input.clientRecordId !== t.clientRecordId;
    if (movesClient && t.workflowId)
      throw new ConflictError("This task belongs to a client's workflow, so its client cannot change");
    const clientRecordId = movesClient ? input.clientRecordId : t.clientRecordId;
    await validateRefs(ctx, {
      clientRecordId: movesClient || input.clientServiceId ? clientRecordId : null,
      clientServiceId: input.clientServiceId,
      assigneeId: input.assigneeId === t.assigneeId ? null : input.assigneeId,
    });

    const data = { ...input };
    if (movesClient && input.clientServiceId === undefined) data.clientServiceId = null;
    if (!clientRecordId) Object.assign(data, { clientVisible: false, notifyClient: false });
    if (input.checklist) data.checklist = mergeChecklist(input.checklist, t.checklist);
    const merged = { ...t, ...data };
    if (!merged.recurrence) Object.assign(data, { recurAnchor: null, recurUntil: null });
    else if (merged.recurrence !== t.recurrence || +merged.dueAt !== +t.dueAt)
      data.recurAnchor = merged.dueAt;
    if (input.status) data.completedAt = input.status === "DONE" ? (t.completedAt ?? new Date()) : null;
    settle({ ...t, ...data });

    let saved = await tx.task.update({ where: { id }, data });
    let created = null;
    if (saved.status === "DONE" && t.status !== "DONE" && saved.recurrence && !saved.nextTaskId) {
      created = await createNext(tx, saved);
      if (created) saved = await tx.task.update({ where: { id }, data: { nextTaskId: created.id } });
    }
    return { before: t, after: saved, next: created };
  });

  if (after.assigneeId !== before.assigneeId) await notifyAssignee(ctx, after);
  const completed = after.status === "DONE" && before.status !== "DONE";
  if (completed && after.notifyClient && after.clientRecordId) {
    const rec = await ctx.db.clientRecord.findFirst({ where: { id: after.clientRecordId } });
    if (rec?.clientUserId)
      await notify(rec.clientUserId, {
        type: "task.completed",
        title: `Update on your work: ${after.title}`,
        body: "This step is complete.",
        link: "/client",
      });
  }
  await logActivity(ctx, {
    verb: completed ? "task.completed" : "task.updated",
    entityType: "task",
    entityId: id,
    clientRecordId: after.clientRecordId,
    summary: `${completed ? "Completed" : "Updated"} task ${after.title}`,
  });
  return { ...after, nextDueAt: next?.dueAt ?? null };
}

/** Tick one checklist item. Locked, so two people ticking different items do not overwrite each other. */
export const tickTask = (ctx, id, { index, done, title }) =>
  ctx.db.$transaction(async (tx) => {
    const t = await lockTask(ctx, tx, id);
    if (t.status === "DONE") throw new ConflictError("Reopen this task to change its checklist");
    if (!t.checklist?.[index]) throw new NotFoundError("Checklist item not found");
    if (title !== undefined && t.checklist[index].title !== title)
      throw new ConflictError("The checklist was edited in the meantime", "changed_elsewhere");
    return tx.task.update({
      where: { id },
      data: { checklist: t.checklist.map((i, n) => (n === index ? { ...i, done } : i)) },
    });
  });

export async function deleteTask(ctx, id) {
  const t = await getTask(ctx, id);
  await ctx.db.task.delete({ where: { id } });
  await logActivity(ctx, {
    verb: "task.deleted",
    entityType: "task",
    entityId: id,
    clientRecordId: t.clientRecordId,
    summary: `Deleted task ${t.title}`,
  });
}

// ---- Client portal: only tasks the professional marked visible ----
export async function listVisibleTasks(actor, page) {
  const rows = await db().task.findMany({
    where: { clientVisible: true, clientRecord: { clientUserId: actor.user.id } },
    select: { id: true, title: true, status: true, dueAt: true, workspace: { select: { name: true } } },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    ...pageArgs(page),
  });
  return toPage(rows, page.limit);
}
