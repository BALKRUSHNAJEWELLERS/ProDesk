import "server-only";
import { z } from "zod";
import { AppError, ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { assertRoom } from "./plan-limits";
import { pageArgs, toPage } from "../api";
import { audit } from "../audit";
import { can } from "../policy";
import { patchOf } from "../schema";
import { isGstin, maskPan, PAN, panOfGstin } from "@/lib/tax-ids";
import {
  awaitingClient,
  clientScope,
  createOnce,
  logActivity,
  requireClient,
  requireMember,
  userNames,
} from "./common";
import { assignInTx, notifyDocumentRequests } from "./engagements";

const optional = (max) => z.string().trim().max(max).nullable().optional();
const taxId = (check, message) =>
  z
    .string()
    .trim()
    .transform((v) => v.toUpperCase().replace(/\s/g, ""))
    .refine(check, message)
    .nullable()
    .optional();

const clientFields = z.object({
  displayName: z.string().trim().min(2).max(160),
  contactPerson: optional(120),
  businessName: optional(160),
  type: optional(40), // business type
  email: z.string().trim().toLowerCase().pipe(z.email()).nullable().optional(),
  phone: optional(20),
  address: optional(500),
  pan: taxId((v) => PAN.test(v), "A PAN looks like ABCDE1234F"),
  gstin: taxId(isGstin, "This is not a valid GSTIN. Check for a typing mistake."),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
  notes: optional(4000),
});
export const clientCreate = clientFields.extend({
  offeringId: z.uuid().optional(), // assign one of the practice's services straight away
  templateId: z.uuid().optional(), // and/or start a workflow
});
export const clientPatch = patchOf(clientFields).extend({
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
});
export const clientFilter = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  tag: z.string().trim().max(30).optional(),
});
export const assignSchema = z.object({ userId: z.uuid() });
export const noteInput = z.object({ body: z.string().trim().min(1, "Write something first").max(4000) });
export const noteCreate = noteInput.extend({ id: z.uuid().optional() });

const include = { assignments: { select: { userId: true } } };

/** The full PAN never leaves the server except through revealPan(). */
const view = ({ pan, ...c }) => ({ ...c, panMasked: maskPan(pan) });

export async function listClients(ctx, f, page) {
  const c = { contains: f.q, mode: "insensitive" };
  const rows = await ctx.db.clientRecord.findMany({
    where: {
      ...clientScope(ctx),
      ...(f.status && { status: f.status }),
      ...(f.tag && { tags: { has: f.tag } }),
      ...(f.q && {
        OR: [
          { displayName: c },
          { businessName: c },
          { contactPerson: c },
          { email: c },
          { phone: c },
          { gstin: c },
        ],
      }),
    },
    include: {
      ...include,
      _count: {
        select: {
          tasks: { where: { status: { not: "DONE" } } },
          engagements: { where: { status: { in: ["NOT_STARTED", "IN_PROGRESS", "ON_HOLD"] } } },
        },
      },
    },
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return {
    ...p,
    items: p.items.map(({ _count, ...r }) => ({
      ...view(r),
      openTasks: _count.tasks,
      activeServices: _count.engagements,
    })),
  };
}

async function checkUnique(ctx, input, exceptId) {
  for (const [field, label] of [
    ["email", "email"],
    ["gstin", "GSTIN"],
  ])
    if (
      input[field] &&
      (await ctx.db.clientRecord.findFirst({
        where: { [field]: input[field], ...(exceptId && { id: { not: exceptId } }) },
        select: { id: true },
      }))
    )
      throw new ValidationError([
        { path: field, message: `A client with this ${label} already exists in your workspace` },
      ]);
}
function checkTaxIds({ pan, gstin }) {
  if (pan && gstin && panOfGstin(gstin) !== pan)
    throw new ValidationError([{ path: "gstin", message: "This GSTIN belongs to a different PAN" }]);
}

export async function createClient(ctx, { offeringId, templateId, ...input }) {
  checkTaxIds(input);
  await checkUnique(ctx, input);
  const { rec, requested } = await ctx.db.$transaction(async (tx) => {
    await assertRoom(tx, ctx.workspaceId, "clients");
    const created = await tx.clientRecord.create({
      data: {
        ...input,
        createdById: ctx.user.id,
        // A member restricted to assigned clients must be able to see what they create
        ...(ctx.membership.restrictToAssigned && {
          assignments: { create: { userId: ctx.user.id, workspaceId: ctx.workspaceId } },
        }),
      },
      include,
    });
    await logActivity(
      { ...ctx, db: tx },
      {
        verb: "client.created",
        entityType: "client",
        entityId: created.id,
        clientRecordId: created.id,
        summary: `Added client ${created.displayName}`,
      },
    );
    // All or nothing: a failed service or workflow must not leave a half-set-up client
    const started =
      offeringId || templateId
        ? await assignInTx(tx, ctx, created.id, { offeringId, templateId, startWorkflow: true })
        : { requested: 0 };
    return { rec: created, requested: started.requested };
  });
  await notifyDocumentRequests(rec, requested);
  return view(rec);
}

export async function getClient(ctx, id) {
  const rec = await requireClient(ctx, id);
  const [assignments, openTasks, openRequests, documents, activeServices] = await Promise.all([
    ctx.db.clientAssignment.findMany({ where: { clientRecordId: id }, select: { userId: true } }),
    ctx.db.task.count({ where: { clientRecordId: id, status: { not: "DONE" } } }),
    ctx.db.documentRequest.count({ where: { clientRecordId: id, ...awaitingClient } }),
    ctx.db.document.count({ where: { clientRecordId: id, deletedAt: null } }),
    ctx.db.clientService.count({
      where: { clientRecordId: id, status: { in: ["NOT_STARTED", "IN_PROGRESS", "ON_HOLD"] } },
    }),
  ]);
  return { ...view(rec), assignments, counts: { openTasks, openRequests, documents, activeServices } };
}

/** Full PAN, for filling in a form. Every look is audited. */
export async function revealPan(ctx, id) {
  const rec = await requireClient(ctx, id);
  if (!rec.pan) throw new NotFoundError("No PAN saved for this client");
  await audit({
    action: "client.pan_view",
    actorId: ctx.user.id,
    workspaceId: ctx.workspaceId,
    resource: `client:${id}`,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  return rec.pan;
}

export async function updateClient(ctx, id, input) {
  const before = await requireClient(ctx, id);
  // Archiving through an edit needs the same permission as archiving directly
  if (input.status && input.status !== before.status && !can(ctx.role, "clients:delete"))
    throw new ForbiddenError();
  checkTaxIds({ ...before, ...input });
  await checkUnique(ctx, input, id);
  const rec = await ctx.db.$transaction(async (tx) => {
    if (input.status === "ACTIVE" && before.status !== "ACTIVE")
      await assertRoom(tx, ctx.workspaceId, "clients");
    return tx.clientRecord.update({ where: { id }, data: input, include });
  });
  await logActivity(ctx, {
    verb: "client.updated",
    entityType: "client",
    entityId: id,
    clientRecordId: id,
    summary:
      input.status && input.status !== before.status
        ? `${input.status === "ACTIVE" ? "Restored" : "Archived"} client`
        : `Updated client ${rec.displayName}`,
  });
  return view(rec);
}

/** Clients are archived, never hard-deleted (documents, tasks and history stay intact). */
export async function archiveClient(ctx, id) {
  await requireClient(ctx, id);
  await ctx.db.clientRecord.update({ where: { id }, data: { status: "ARCHIVED" } });
  await audit({
    action: "client.archive",
    actorId: ctx.user.id,
    workspaceId: ctx.workspaceId,
    resource: `client:${id}`,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  await logActivity(ctx, {
    verb: "client.archived",
    entityType: "client",
    entityId: id,
    clientRecordId: id,
    summary: "Archived client",
  });
}

export async function assignClient(ctx, id, { userId }) {
  await requireClient(ctx, id);
  await requireMember(ctx, userId);
  await ctx.db.clientAssignment.createMany({ data: [{ clientRecordId: id, userId }], skipDuplicates: true });
  await logActivity(ctx, {
    verb: "client.assigned",
    entityType: "client",
    entityId: id,
    clientRecordId: id,
    summary: "Assigned a team member",
  });
}

export async function unassignClient(ctx, id, userId) {
  await requireClient(ctx, id);
  const { count } = await ctx.db.clientAssignment.deleteMany({ where: { clientRecordId: id, userId } });
  if (!count) throw new NotFoundError("Assignment not found");
}

// ----- Notes: internal and dated. Authors edit their own; managers can remove any. -----

export async function listNotes(ctx, clientRecordId, page) {
  await requireClient(ctx, clientRecordId);
  const rows = await ctx.db.clientNote.findMany({
    where: { clientRecordId },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  const names = await userNames(p.items.map((n) => n.authorId));
  return { ...p, items: p.items.map((n) => ({ ...n, authorName: names[n.authorId] ?? "Former member" })) };
}

/** `id` is optional and chosen by the app: sending the same note twice saves it once. */
export async function addNote(ctx, clientRecordId, { id, body }) {
  await requireClient(ctx, clientRecordId);
  return createOnce(
    id && (() => ctx.db.clientNote.findFirst({ where: { id, clientRecordId, authorId: ctx.user.id } })),
    () => insertNote(ctx, clientRecordId, { id, body }),
  );
}
async function insertNote(ctx, clientRecordId, data) {
  const n = await ctx.db.clientNote.create({ data: { ...data, clientRecordId, authorId: ctx.user.id } });
  await logActivity(ctx, {
    verb: "note.created",
    entityType: "note",
    entityId: n.id,
    clientRecordId,
    summary: "Added a note", // the text itself stays in the note
  });
  return n;
}

async function requireNote(ctx, clientRecordId, id) {
  await requireClient(ctx, clientRecordId);
  const n = await ctx.db.clientNote.findFirst({ where: { id, clientRecordId } });
  if (!n) throw new NotFoundError("Note not found");
  return n;
}
export async function updateNote(ctx, clientRecordId, id, { body }) {
  const n = await requireNote(ctx, clientRecordId, id);
  if (n.authorId !== ctx.user.id)
    throw new AppError("Only the author can edit a note", { status: 403, code: "forbidden" });
  return ctx.db.clientNote.update({ where: { id }, data: { body } });
}
export async function deleteNote(ctx, clientRecordId, id) {
  const n = await requireNote(ctx, clientRecordId, id);
  if (n.authorId !== ctx.user.id && !can(ctx.role, "clients:delete")) throw new ForbiddenError();
  await ctx.db.clientNote.delete({ where: { id } });
  await logActivity(ctx, {
    verb: "note.deleted",
    entityType: "note",
    entityId: id,
    clientRecordId,
    summary: "Deleted a note",
  });
}

/** Every active client the member can see, for dropdowns. */
export const clientOptions = async (ctx) =>
  (
    await ctx.db.clientRecord.findMany({
      where: { status: "ACTIVE", ...clientScope(ctx) },
      select: { id: true, displayName: true },
      orderBy: [{ displayName: "asc" }, { id: "asc" }],
      take: 2000,
    })
  ).map((c) => [c.id, c.displayName]);
