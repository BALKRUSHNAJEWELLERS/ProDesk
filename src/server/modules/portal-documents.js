import "server-only";
import { z } from "zod";
import { db } from "../db";
import { rateLimit } from "../rate-limit";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { pageArgs, toPage } from "../api";
import { requestState, waitsForClient } from "@/lib/documents";
import { awaitingClient, notify, userNames, workspaceManagers } from "./common";
import { afterNewVersion, claimFile } from "./documents";
import { withDocument } from "./document-requests";
import { createPendingFile, signedDownload, uploadBase } from "./files";

/*
 * The client's side: only what is addressed to, or shared with, this client account. These queries are not
 * workspace-scoped (a client can have several practices), so every one must filter on the client's own id.
 */
const mine = (actor) => ({ clientRecord: { clientUserId: actor.user.id } });
const sharedWith = (actor) => ({ deletedAt: null, sharedWithClient: true, ...mine(actor) });

export const requestUploadSchema = uploadBase.omit({ purpose: true });
export const clientComment = z.object({ body: z.string().trim().min(1).max(2000) });

const requestSelect = {
  id: true,
  title: true,
  description: true,
  category: true,
  dueAt: true,
  status: true,
  createdAt: true,
  fulfilledAt: true,
  workspace: { select: { name: true } },
  fulfilledBy: {
    select: {
      id: true,
      reviewStatus: true,
      reviewNote: true,
      deletedAt: true,
      sharedWithClient: true,
    },
  },
};
const requestView = ({ fulfilledBy: d, ...r }) => {
  const state = requestState({ ...r, fulfilledBy: d });
  return {
    ...r,
    state,
    reviewNote: state === "REJECTED" ? d.reviewNote : null,
    documentId: d && !d.deletedAt && d.sharedWithClient ? d.id : null, // only what they can open
  };
};

export async function listOwnRequests(actor, page) {
  const rows = await db().documentRequest.findMany({
    where: { ...mine(actor), status: { not: "CANCELLED" } },
    select: requestSelect,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return { ...p, items: p.items.map(requestView) };
}

/** What this client still has to send, soonest deadline first. */
export async function listOwnWaiting(actor, take) {
  const rows = await db().documentRequest.findMany({
    where: { ...mine(actor), ...awaitingClient },
    select: requestSelect,
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    take,
  });
  return rows.map(requestView);
}
export const countOwnWaiting = (actor) =>
  db().documentRequest.count({ where: { ...mine(actor), ...awaitingClient } });

async function requireWaiting(tx, actor, id) {
  const r = await tx.documentRequest.findFirst({ where: { id, ...mine(actor) }, include: withDocument });
  if (!r) throw new NotFoundError("Request not found");
  if (!waitsForClient(requestState(r)))
    throw new ValidationError([{ path: "id", message: "This request is not open" }]);
  return r;
}

export async function startRequestUpload(actor, id, input) {
  await rateLimit(`upload:user:${actor.user.id}`, { limit: 120, windowSeconds: 3600 });
  const r = await requireWaiting(db(), actor, id);
  return createPendingFile({
    ...input,
    workspaceId: r.workspaceId,
    uploaderId: actor.user.id,
    purpose: "document",
  }).catch((e) => {
    // The practice's plan is not the client's business
    if (e.code === "plan_limit")
      throw new ConflictError(
        "This practice cannot receive more files right now. Please contact them.",
        "practice_full",
      );
    throw e;
  });
}

/** Who in the practice should hear about it: the person involved, or the managers if they have left. */
async function notifyPractice(workspaceId, userId, message) {
  const member =
    userId && (await db().membership.findUnique({ where: { userId_workspaceId: { userId, workspaceId } } }));
  for (const id of member ? [userId] : await workspaceManagers(workspaceId)) await notify(id, message);
}

/** The client's file answers the request: a new document, or a new version of the one that was rejected. */
export async function fulfilRequest(actor, id, { fileId }) {
  // The same upload sent again after a lost answer: it already counts
  const done = await db().documentRequest.findFirst({
    where: {
      id,
      ...mine(actor),
      fulfilledBy: { versions: { some: { fileId, createdById: actor.user.id } } },
    },
    select: { fulfilledById: true },
  });
  if (done) return { id: done.fulfilledById };
  const { workspaceId } = await requireWaiting(db(), actor, id);
  const file = await claimFile({ uploaderId: actor.user.id, workspaceId }, fileId);
  const upload = { fileId, createdById: actor.user.id };
  const { r, documentId } = await db().$transaction(async (tx) => {
    // Lock order is document, then request, as when the practice deletes a document
    const before = await requireWaiting(tx, actor, id);
    if (before.fulfilledById)
      await tx.$queryRaw`SELECT id FROM documents WHERE id = ${before.fulfilledById} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM document_requests WHERE id = ${id} FOR UPDATE`;
    const request = await requireWaiting(tx, actor, id); // things may have changed while waiting
    let docId = request.fulfilledById;
    if (docId) {
      const doc = await tx.document.findFirst({
        where: { id: docId, workspaceId },
        include: { versions: { orderBy: { version: "desc" }, take: 1 } },
      });
      await tx.documentVersion.create({
        data: { ...upload, documentId: docId, version: (doc.versions[0]?.version ?? 0) + 1 },
      });
      await tx.document.update({
        where: { id: docId },
        data: { ...afterNewVersion(doc), sharedWithClient: true },
      });
    } else {
      const doc = await tx.document.create({
        data: {
          workspaceId,
          clientRecordId: request.clientRecordId,
          name: `${request.title} (${file.filename})`.slice(0, 200),
          category: request.category,
          folder: "Client uploads",
          sharedWithClient: true,
          reviewStatus: "PENDING",
          createdById: actor.user.id,
          versions: { create: { ...upload, version: 1 } },
        },
      });
      docId = doc.id;
    }
    await tx.documentRequest.update({
      where: { id },
      data: { status: "FULFILLED", fulfilledById: docId, fulfilledAt: new Date() },
    });
    await tx.activityLog.create({
      data: {
        workspaceId,
        actorId: actor.user.id,
        clientRecordId: request.clientRecordId,
        verb: request.fulfilledById ? "docrequest.replaced" : "docrequest.fulfilled",
        entityType: "document_request",
        entityId: id,
        summary: `Client ${request.fulfilledById ? "replaced" : "provided"} ${request.title}`,
      },
    });
    return { r: request, documentId: docId };
  });
  await notifyPractice(workspaceId, r.createdById, {
    type: "document.received",
    title: `Document ${r.fulfilledById ? "replaced" : "received"}: ${r.title}`,
    link: `/pro/documents/${documentId}`,
  });
  return { id: documentId };
}

const documentSelect = {
  id: true,
  name: true,
  category: true,
  reviewStatus: true,
  reviewNote: true,
  createdAt: true,
  updatedAt: true,
  workspace: { select: { name: true } },
  versions: {
    orderBy: { version: "desc" },
    select: {
      version: true,
      createdAt: true,
      createdById: true,
      file: { select: { filename: true, sizeBytes: true, mimeType: true } },
    },
  },
};
const documentView = (actor, { versions, ...d }) => ({
  ...d,
  reviewNote: d.reviewStatus === "REJECTED" ? d.reviewNote : null,
  versions: versions.map(({ createdById, ...v }) => ({ ...v, byYou: createdById === actor.user.id })),
});

export async function listSharedDocuments(actor, page) {
  const rows = await db().document.findMany({
    where: sharedWith(actor),
    select: documentSelect,
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return { ...p, items: p.items.map((d) => documentView(actor, d)) };
}

/** One shared document with the comments meant for the client and the request it can be replaced through. */
export async function getSharedDocument(actor, id) {
  const d = await db().document.findFirst({
    where: { id, ...sharedWith(actor) },
    select: {
      ...documentSelect,
      comments: { where: { clientVisible: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 500 },
      fulfils: { where: { status: "FULFILLED" }, select: { id: true }, take: 1 },
    },
  });
  if (!d) throw new NotFoundError("Document not found");
  const { comments, fulfils, ...doc } = d;
  const names = await userNames(comments.map((c) => c.authorId));
  return {
    ...documentView(actor, doc),
    replaceRequestId: doc.reviewStatus === "REJECTED" ? (fulfils[0]?.id ?? null) : null,
    comments: comments.map((c) => ({
      id: c.id,
      body: c.body,
      createdAt: c.createdAt,
      author: c.authorId === actor.user.id ? "You" : (names[c.authorId] ?? "Practice"),
    })),
  };
}

/** Clients get the latest version only; an earlier one may have been replaced for a reason. */
export async function downloadSharedDocument(actor, id, { preview } = {}) {
  const d = await db().document.findFirst({
    where: { id, ...sharedWith(actor) },
    include: { versions: { orderBy: { version: "desc" }, take: 1, include: { file: true } } },
  });
  if (!d || !d.versions[0]) throw new NotFoundError("Document not found");
  return signedDownload(d.versions[0].file, actor, { workspaceId: d.workspaceId, preview });
}

export async function addClientComment(actor, id, { body }) {
  await rateLimit(`comment:user:${actor.user.id}`, { limit: 60, windowSeconds: 3600 });
  const d = await db().document.findFirst({
    where: { id, ...sharedWith(actor) },
    include: { fulfils: { select: { createdById: true }, take: 1 } },
  });
  if (!d) throw new NotFoundError("Document not found");
  const c = await db().$transaction(async (tx) => {
    const row = await tx.documentComment.create({
      data: {
        workspaceId: d.workspaceId,
        documentId: id,
        authorId: actor.user.id,
        body,
        clientVisible: true,
      },
    });
    await tx.activityLog.create({
      data: {
        workspaceId: d.workspaceId,
        actorId: actor.user.id,
        clientRecordId: d.clientRecordId,
        verb: "document.commented",
        entityType: "document",
        entityId: id,
        summary: `Client commented on ${d.name}`,
      },
    });
    return row;
  });
  await notifyPractice(d.workspaceId, d.reviewedById ?? d.fulfils[0]?.createdById ?? d.createdById, {
    type: "document.comment",
    title: `Client comment on ${d.name}`.slice(0, 200),
    link: `/pro/documents/${id}`,
  });
  return { id: c.id, body: c.body, createdAt: c.createdAt };
}
