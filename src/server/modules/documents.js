import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { pageArgs, toPage } from "../api";
import { can } from "../policy";
import { CATEGORY_IDS, categoryLabel } from "@/lib/documents";
import { awaitingClient, logActivity, notify, recordScope, requireClient, userNames } from "./common";
import { signedDownload } from "./files";

/*
 * Documents as the practice sees them. A document has numbered versions; each version is one private file.
 *   NOT_REQUIRED       the practice's own file
 *   PENDING            waiting for the practice to check it (everything a client sends starts here)
 *   APPROVED, REJECTED the decision on the latest version; a new version goes back to PENDING
 * Requests to clients live in document-requests.js, the client's side in portal-documents.js.
 */
const category = z.enum(CATEGORY_IDS);
const folder = z
  .string()
  .trim()
  .max(120)
  .transform((v) => v || null)
  .nullable();
export const documentCreate = z.object({
  clientRecordId: z.uuid().nullable().optional(),
  name: z.string().trim().min(1).max(200),
  category: category.default("OTHER"),
  folder: folder.optional(),
  fileId: z.uuid(),
  sharedWithClient: z.boolean().default(false),
  needsReview: z.boolean().default(false),
});
export const documentPatch = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  category: category.optional(),
  folder: folder.optional(),
  sharedWithClient: z.boolean().optional(),
});
export const versionCreate = z.object({ fileId: z.uuid() });
export const documentFilter = z.object({
  clientRecordId: z.union([z.uuid(), z.literal("none")]).optional(), // "none": the practice's own files
  category: category.optional(),
  reviewStatus: z.enum(["NOT_REQUIRED", "PENDING", "APPROVED", "REJECTED"]).optional(),
  folder: z.string().max(120).optional(),
  q: z.string().trim().max(100).optional(),
});
export const reviewInput = z
  .object({
    decision: z.enum(["APPROVE", "REJECT"]),
    version: z.number().int().positive(), // the version that was looked at
    note: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.decision !== "REJECT" || v.note, {
    path: ["note"],
    message: "Tell the client what is wrong",
  });
export const commentCreate = z.object({
  body: z.string().trim().min(1).max(2000),
  clientVisible: z.boolean().default(false),
});

const docView = (d) => ({
  id: d.id,
  name: d.name,
  category: d.category,
  folder: d.folder,
  clientRecordId: d.clientRecordId,
  sharedWithClient: d.sharedWithClient,
  reviewStatus: d.reviewStatus,
  reviewNote: d.reviewNote,
  reviewedAt: d.reviewedAt,
  reviewedById: d.reviewedById,
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
  versions: d.versions?.map((v) => ({
    version: v.version,
    createdAt: v.createdAt,
    createdById: v.createdById,
    filename: v.file.filename,
    sizeBytes: v.file.sizeBytes,
    mimeType: v.file.mimeType,
  })),
});
const withVersions = { versions: { orderBy: { version: "desc" }, include: { file: true } } };

/** The file must be a finished upload by this user, in this workspace, and not yet attached to anything. */
export async function claimFile({ uploaderId, workspaceId }, fileId) {
  const f = await db().storedFile.findFirst({
    where: { id: fileId, uploaderId, workspaceId, purpose: "document", status: "READY", version: null },
  });
  if (!f)
    throw new ValidationError([
      { path: "fileId", message: "Upload not found, not completed, or already used" },
    ]);
  return f;
}
export const claimOwnFile = (ctx, fileId) =>
  claimFile({ uploaderId: ctx.user.id, workspaceId: ctx.workspaceId }, fileId);

function checkShare(ctx, clientRecordId) {
  if (!can(ctx.role, "documents:share")) throw new ForbiddenError();
  if (!clientRecordId)
    throw new ValidationError([{ path: "sharedWithClient", message: "Only client documents can be shared" }]);
}

const logDoc = (ctx, tx, d, verb, summary) =>
  logActivity(
    { ...ctx, db: tx },
    { verb, entityType: "document", entityId: d.id, clientRecordId: d.clientRecordId, summary },
  );
const auditDoc = (ctx, action, id, meta) =>
  audit({
    action,
    actorId: ctx.user.id,
    workspaceId: ctx.workspaceId,
    resource: `document:${id}`,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    meta,
  });

/** Tell the client's account, if they have one. */
async function notifyClient(ctx, clientRecordId, message) {
  const rec = clientRecordId && (await ctx.db.clientRecord.findFirst({ where: { id: clientRecordId } }));
  if (rec?.clientUserId) await notify(rec.clientUserId, message);
}
const notifyShared = (ctx, d) =>
  notifyClient(ctx, d.clientRecordId, {
    type: "document.shared",
    title: "A document was shared with you",
    body: d.name,
    link: `/client/documents/${d.id}`,
  });

export async function createDocument(ctx, { fileId, needsReview, ...input }) {
  // The same upload sent again after a lost answer: give back the document it already became
  const before = await ctx.db.document.findFirst({
    where: { createdById: ctx.user.id, versions: { some: { fileId, version: 1 } } },
    include: withVersions,
  });
  if (before) return docView(before);
  await claimOwnFile(ctx, fileId);
  if (input.clientRecordId) await requireClient(ctx, input.clientRecordId);
  else if (ctx.membership.restrictToAssigned)
    throw new ValidationError([{ path: "clientRecordId", message: "Choose one of your clients" }]);
  if (input.sharedWithClient) checkShare(ctx, input.clientRecordId);
  if (needsReview && !input.clientRecordId)
    throw new ValidationError([{ path: "needsReview", message: "Only client documents are reviewed" }]);
  const doc = await ctx.db.$transaction(async (tx) => {
    const d = await tx.document.create({
      data: {
        ...input,
        reviewStatus: needsReview ? "PENDING" : "NOT_REQUIRED",
        createdById: ctx.user.id,
        versions: { create: { fileId, version: 1, createdById: ctx.user.id } },
      },
      include: withVersions,
    });
    await logDoc(ctx, tx, d, "document.created", `Added document ${d.name}`);
    return d;
  });
  if (doc.sharedWithClient) await notifyShared(ctx, doc);
  return docView(doc);
}

export async function listDocuments(ctx, f, page) {
  const contains = { contains: f.q, mode: "insensitive" };
  const rows = await ctx.db.document.findMany({
    where: {
      deletedAt: null,
      ...recordScope(ctx),
      ...(f.clientRecordId && { clientRecordId: f.clientRecordId === "none" ? null : f.clientRecordId }),
      ...(f.category && { category: f.category }),
      ...(f.reviewStatus && { reviewStatus: f.reviewStatus }),
      ...(f.folder && { folder: f.folder }),
      ...(f.q && { OR: [{ name: contains }, { versions: { some: { file: { filename: contains } } } }] }),
    },
    include: withVersions,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return { ...p, items: p.items.map(docView) };
}

/** One folder per client (id null: the practice's own files) with counts, most in need of review first. */
export async function documentFolders(ctx) {
  const where = { deletedAt: null, ...recordScope(ctx) };
  const [docs, pending, waiting] = await Promise.all([
    ctx.db.document.groupBy({ by: ["clientRecordId"], where, _count: true }),
    ctx.db.document.groupBy({
      by: ["clientRecordId"],
      where: { ...where, reviewStatus: "PENDING" },
      _count: true,
    }),
    ctx.db.documentRequest.groupBy({
      by: ["clientRecordId"],
      where: { ...awaitingClient, ...recordScope(ctx) },
      _count: true,
    }),
  ]);
  const count = (rows) => new Map(rows.map((r) => [r.clientRecordId, r._count]));
  const [d, p, w] = [docs, pending, waiting].map(count);
  const ids = [...new Set([...d.keys(), ...w.keys()])];
  const clients = await ctx.db.clientRecord.findMany({
    where: { id: { in: ids.filter(Boolean) } },
    select: { id: true, displayName: true },
  });
  const names = new Map(clients.map((c) => [c.id, c.displayName]));
  return ids
    .map((id) => ({
      id,
      name: id ? names.get(id) : "Practice files",
      documents: d.get(id) ?? 0,
      pending: p.get(id) ?? 0,
      waiting: w.get(id) ?? 0,
    }))
    .sort((a, b) => b.pending - a.pending || a.name.localeCompare(b.name));
}

/** Folder names and category counts in use inside one client's folder (null: the practice's own files). */
export async function folderContents(ctx, clientRecordId) {
  const where = { deletedAt: null, clientRecordId, ...recordScope(ctx) };
  const [folders, categories] = await Promise.all([
    ctx.db.document.groupBy({ by: ["folder"], where, _count: true }),
    ctx.db.document.groupBy({ by: ["category"], where, _count: true }),
  ]);
  return {
    folders: folders
      .filter((f) => f.folder)
      .map((f) => ({ name: f.folder, count: f._count }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    categories: Object.fromEntries(categories.map((c) => [c.category, c._count])),
  };
}

async function requireDocument(ctx, id) {
  const d = await ctx.db.document.findFirst({
    where: { id, deletedAt: null, ...recordScope(ctx) },
    include: withVersions,
  });
  if (!d) throw new NotFoundError("Document not found");
  return d;
}
/** The same, holding the row until the transaction ends, so versions and decisions cannot cross. */
async function lockDocument(ctx, tx, id) {
  await tx.$queryRaw`SELECT id FROM documents WHERE id = ${id} FOR UPDATE`;
  return requireDocument({ ...ctx, db: tx }, id);
}
export async function getDocument(ctx, id) {
  return docView(await requireDocument(ctx, id));
}

export async function updateDocument(ctx, id, input) {
  const { before, after } = await ctx.db.$transaction(async (tx) => {
    const d = await lockDocument(ctx, tx, id);
    if (input.sharedWithClient) checkShare(ctx, d.clientRecordId);
    else if (input.sharedWithClient === false && !can(ctx.role, "documents:share"))
      throw new ForbiddenError();
    const changed = (key) => input[key] !== undefined && input[key] !== d[key];
    const events = [
      changed("name") && ["document.renamed", `Renamed ${d.name} to ${input.name}`],
      changed("category") && [
        "document.categorised",
        `Moved ${d.name} from ${categoryLabel(d.category)} to ${categoryLabel(input.category)}`,
      ],
      changed("folder") && [
        "document.moved",
        input.folder ? `Moved ${d.name} to folder ${input.folder}` : `Took ${d.name} out of its folder`,
      ],
      changed("sharedWithClient") &&
        (input.sharedWithClient
          ? ["document.shared", `Shared ${d.name} with the client`]
          : ["document.unshared", `Stopped sharing ${d.name}`]),
    ].filter(Boolean);
    const u = await tx.document.update({ where: { id }, data: input, include: withVersions });
    for (const [verb, summary] of events) await logDoc(ctx, tx, d, verb, summary);
    return { before: d, after: u };
  });
  if (after.sharedWithClient && !before.sharedWithClient) await notifyShared(ctx, after);
  if (after.sharedWithClient !== before.sharedWithClient)
    await auditDoc(ctx, `document.${after.sharedWithClient ? "share" : "unshare"}`, id);
  else await auditDoc(ctx, "document.update", id);
  return docView(after);
}

/** Data for a document that just got a new version: an earlier decision no longer applies to it. */
export const afterNewVersion = (d) => ({
  updatedAt: new Date(),
  ...(d.reviewStatus !== "NOT_REQUIRED" && {
    reviewStatus: "PENDING",
    reviewNote: null,
    reviewedAt: null,
    reviewedById: null,
  }),
});

export async function addVersion(ctx, id, { fileId }) {
  await claimOwnFile(ctx, fileId);
  return ctx.db.$transaction(async (tx) => {
    const d = await lockDocument(ctx, tx, id);
    const version = (d.versions[0]?.version ?? 0) + 1;
    await tx.documentVersion.create({
      data: { documentId: id, fileId, version, createdById: ctx.user.id },
    });
    const u = await tx.document.update({
      where: { id },
      data: afterNewVersion(d),
      include: withVersions,
    });
    await logDoc(ctx, tx, d, "document.version_added", `Added version ${version} of ${d.name}`);
    return docView(u);
  });
}

/** Approve or reject the latest version. A rejection reopens the request so the client can replace the file. */
export async function reviewDocument(ctx, id, { decision, version, note }) {
  const approved = decision === "APPROVE";
  const doc = await ctx.db.$transaction(async (tx) => {
    const d = await lockDocument(ctx, tx, id);
    if (d.reviewStatus === "NOT_REQUIRED")
      throw new ConflictError(
        "This is the practice's own file. It does not need a review.",
        "not_reviewable",
      );
    if (d.versions[0].version !== version)
      throw new ConflictError("A newer version has arrived. Reload and check it first.", "newer_version");
    const status = approved ? "APPROVED" : "REJECTED";
    if (d.reviewStatus === status) throw new ConflictError(`Already ${status.toLowerCase()}`, "no_change");
    const u = await tx.document.update({
      where: { id },
      data: {
        reviewStatus: status,
        reviewNote: note || null,
        reviewedById: ctx.user.id,
        reviewedAt: new Date(),
      },
      include: withVersions,
    });
    // The client replaces a file through its request, so a rejected file without one gets one
    if (!approved && !(await tx.documentRequest.findFirst({ where: { fulfilledById: id } })))
      await tx.documentRequest.create({
        data: {
          clientRecordId: d.clientRecordId,
          title: d.name,
          category: d.category,
          createdById: ctx.user.id,
          status: "FULFILLED",
          fulfilledById: id,
          fulfilledAt: d.createdAt,
        },
      });
    await logDoc(
      ctx,
      tx,
      d,
      approved ? "document.approved" : "document.rejected",
      approved
        ? `Approved ${d.name} (version ${version})`
        : `Rejected ${d.name} (version ${version}): ${note}`,
    );
    return u;
  });
  await auditDoc(ctx, approved ? "document.approve" : "document.reject", id, { version });
  await notifyClient(ctx, doc.clientRecordId, {
    type: approved ? "document.approved" : "document.rejected",
    title: approved ? "Your document was approved" : "A document needs to be replaced",
    body: approved ? doc.name : `${doc.name}: ${note}`.slice(0, 300),
    link: approved && doc.sharedWithClient ? `/client/documents/${id}` : "/client/document-requests",
  });
  return docView(doc);
}

/**
 * Soft delete: content is retained in storage for the retention period, access is removed. If the file was
 * never approved, the request it answered opens again: the document is still missing.
 */
export async function deleteDocument(ctx, id) {
  await ctx.db.$transaction(async (tx) => {
    const d = await lockDocument(ctx, tx, id);
    await tx.document.update({ where: { id }, data: { deletedAt: new Date(), sharedWithClient: false } });
    if (d.reviewStatus === "PENDING" || d.reviewStatus === "REJECTED")
      await tx.documentRequest.updateMany({
        where: { fulfilledById: id },
        data: { status: "OPEN", fulfilledById: null, fulfilledAt: null },
      });
    await logDoc(ctx, tx, d, "document.deleted", `Deleted document ${d.name}`);
  });
  await auditDoc(ctx, "document.delete", id);
}

export async function downloadDocument(ctx, id, { version, preview } = {}) {
  const d = await requireDocument(ctx, id);
  const v = version ? d.versions.find((x) => x.version === version) : d.versions[0];
  if (!v) throw new NotFoundError("Version not found");
  return signedDownload(v.file, ctx, { workspaceId: ctx.workspaceId, preview });
}

// ---- Comments: kept as written, so the discussion stays part of the document's record ----
export async function listComments(ctx, documentId) {
  await requireDocument(ctx, documentId);
  const rows = await ctx.db.documentComment.findMany({
    where: { documentId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 500,
  });
  const names = await userNames(rows.map((c) => c.authorId));
  return rows.map(({ id, body, clientVisible, createdAt, authorId }) => ({
    id,
    body,
    clientVisible,
    createdAt,
    author: names[authorId] ?? "Former user",
  }));
}

export async function addComment(ctx, documentId, { body, clientVisible }) {
  const d = await requireDocument(ctx, documentId);
  if (clientVisible) {
    if (!can(ctx.role, "documents:share")) throw new ForbiddenError();
    if (!d.sharedWithClient)
      throw new ValidationError([
        { path: "clientVisible", message: "Share the document first, or keep this comment internal" },
      ]);
  }
  const c = await ctx.db.$transaction(async (tx) => {
    const row = await tx.documentComment.create({
      data: { documentId, body, clientVisible, authorId: ctx.user.id },
    });
    await logDoc(
      ctx,
      tx,
      d,
      "document.commented",
      `Commented on ${d.name}${clientVisible ? " (visible to the client)" : ""}`,
    );
    return row;
  });
  if (clientVisible)
    await notifyClient(ctx, d.clientRecordId, {
      type: "document.comment",
      title: "New comment on a document",
      body: d.name,
      link: `/client/documents/${d.id}`,
    });
  return { id: c.id, body: c.body, clientVisible: c.clientVisible, createdAt: c.createdAt };
}

/** Everything that happened to a document, newest first. Who opened the file is for managers only. */
export async function documentHistory(ctx, id) {
  const d = await requireDocument(ctx, id);
  const requests = await ctx.db.documentRequest.findMany({
    where: { fulfilledById: id },
    select: { id: true },
  });
  const files = new Map(d.versions.map((v) => [`file:${v.file.id}`, v.version]));
  const [events, access] = await Promise.all([
    ctx.db.activityLog.findMany({
      where: { entityId: { in: [id, ...requests.map((r) => r.id)] } },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    can(ctx.role, "documents:audit")
      ? db().auditLog.findMany({
          where: {
            workspaceId: ctx.workspaceId,
            action: { in: ["file.download", "file.preview"] },
            resource: { in: [...files.keys()] },
          },
          orderBy: { at: "desc" },
          take: 200,
        })
      : [],
  ]);
  const names = await userNames([...events, ...access].map((e) => e.actorId));
  const who = (e) => names[e.actorId] ?? "System";
  return [
    ...events.map((e) => ({ id: e.id, at: e.createdAt, by: who(e), verb: e.verb, summary: e.summary })),
    ...access.map((a) => ({
      id: a.id,
      at: a.at,
      by: who(a),
      verb: a.action,
      summary: `${a.action === "file.preview" ? "Previewed" : "Downloaded"} version ${files.get(a.resource)}`,
    })),
  ].sort((a, b) => b.at - a.at);
}
