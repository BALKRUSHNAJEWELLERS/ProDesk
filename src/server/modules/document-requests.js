import "server-only";
import { z } from "zod";
import { NotFoundError, ValidationError } from "../errors";
import { pageArgs, toPage } from "../api";
import { CATEGORY_IDS, requestState } from "@/lib/documents";
import { awaitingClient, logActivity, notify, recordScope, requireClient } from "./common";
import { claimOwnFile } from "./documents";

// Asking clients for documents, as the practice sees it. requestState() explains the lifecycle.
const item = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional(),
  category: z.enum(CATEGORY_IDS).default("OTHER"),
});
export const requestCreate = item.extend({ clientRecordId: z.uuid(), dueAt: z.coerce.date().optional() });
export const requestBatch = z.object({
  clientRecordId: z.uuid(),
  dueAt: z.coerce.date().optional(),
  items: z.array(item).min(1, "Choose at least one document").max(30),
});
export const requestPatch = z.object({ status: z.literal("CANCELLED") });
export const requestFilter = z.object({
  status: z.enum(["OPEN", "FULFILLED", "CANCELLED"]).optional(),
  clientRecordId: z.uuid().optional(),
});
export const fulfilSchema = z.object({ fileId: z.uuid() });

export const withDocument = {
  fulfilledBy: { select: { id: true, reviewStatus: true, reviewNote: true, deletedAt: true } },
};
const requestView = ({ fulfilledBy, ...r }) => ({
  ...r,
  state: requestState({ ...r, fulfilledBy }),
  reviewNote: fulfilledBy?.reviewStatus === "REJECTED" ? fulfilledBy.reviewNote : null,
});

export async function createRequests(ctx, { clientRecordId, dueAt, items }) {
  const rec = await requireClient(ctx, clientRecordId);
  const rows = await ctx.db.$transaction(async (tx) => {
    const created = [];
    for (const i of items) {
      const r = await tx.documentRequest.create({
        data: { ...i, clientRecordId, dueAt, createdById: ctx.user.id },
      });
      await logActivity(
        { ...ctx, db: tx },
        {
          verb: "docrequest.created",
          entityType: "document_request",
          entityId: r.id,
          clientRecordId,
          summary: `Requested ${r.title}`,
        },
      );
      created.push(r);
    }
    return created;
  });
  if (rec.clientUserId)
    await notify(rec.clientUserId, {
      type: "document.requested",
      title:
        rows.length === 1 ? `Document requested: ${rows[0].title}` : `${rows.length} documents requested`,
      body:
        rows.length === 1
          ? undefined
          : rows
              .map((r) => r.title)
              .join(", ")
              .slice(0, 300),
      link: "/client/document-requests",
    });
  return rows;
}
export const createRequest = async (ctx, { clientRecordId, dueAt, ...i }) =>
  (await createRequests(ctx, { clientRecordId, dueAt, items: [i] }))[0];

export async function listRequests(ctx, f, page) {
  const rows = await ctx.db.documentRequest.findMany({
    where: {
      ...recordScope(ctx),
      ...(f.status && { status: f.status }),
      ...(f.clientRecordId && { clientRecordId: f.clientRecordId }),
    },
    include: withDocument,
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return { ...p, items: p.items.map(requestView) };
}

/** Requests that still wait for a client, soonest deadline first. */
export async function listWaiting(ctx, { clientRecordId, take = 50 } = {}) {
  const rows = await ctx.db.documentRequest.findMany({
    where: { ...awaitingClient, ...recordScope(ctx), ...(clientRecordId && { clientRecordId }) },
    include: withDocument,
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    take,
  });
  return rows.map(requestView);
}

/** Categories with nothing usable on file for this client and no request under way. */
export async function missingCategories(ctx, clientRecordId) {
  await requireClient(ctx, clientRecordId);
  const [docs, requests] = await Promise.all([
    ctx.db.document.findMany({
      where: { clientRecordId, deletedAt: null, reviewStatus: { not: "REJECTED" } },
      distinct: ["category"],
      select: { category: true },
    }),
    ctx.db.documentRequest.findMany({
      where: { clientRecordId, ...awaitingClient },
      distinct: ["category"],
      select: { category: true },
    }),
  ]);
  const covered = new Set([...docs, ...requests].map((r) => r.category));
  return CATEGORY_IDS.filter((c) => c !== "OTHER" && !covered.has(c));
}

async function lockRequest(ctx, tx, id) {
  await tx.$queryRaw`SELECT id FROM document_requests WHERE id = ${id} FOR UPDATE`;
  const r = await tx.documentRequest.findFirst({ where: { id, ...recordScope(ctx) }, include: withDocument });
  if (!r) throw new NotFoundError("Request not found");
  return r;
}

/** Stop waiting: allowed while nothing usable has arrived. A rejected file stays on record as rejected. */
export async function cancelRequest(ctx, id) {
  return ctx.db.$transaction(async (tx) => {
    const r = await lockRequest(ctx, tx, id);
    if (!["OPEN", "REJECTED"].includes(requestState(r)))
      throw new ValidationError([{ path: "id", message: "Only open requests can be cancelled" }]);
    await logActivity(
      { ...ctx, db: tx },
      {
        verb: "docrequest.cancelled",
        entityType: "document_request",
        entityId: id,
        clientRecordId: r.clientRecordId,
        summary: `Cancelled the request for ${r.title}`,
      },
    );
    return tx.documentRequest.update({
      where: { id },
      data: { status: "CANCELLED", fulfilledById: null, fulfilledAt: null },
    });
  });
}

/** Attach a file the client handed over some other way (email, in person) to an open request. */
export async function receiveRequest(ctx, id, { fileId }) {
  const file = await claimOwnFile(ctx, fileId);
  return ctx.db.$transaction(async (tx) => {
    const r = await lockRequest(ctx, tx, id);
    if (r.status !== "OPEN") throw new ValidationError([{ path: "id", message: "This request is not open" }]);
    const d = await tx.document.create({
      data: {
        clientRecordId: r.clientRecordId,
        name: `${r.title} (${file.filename})`.slice(0, 200),
        category: r.category,
        folder: "Client documents",
        reviewStatus: "PENDING",
        createdById: ctx.user.id,
        versions: { create: { fileId, version: 1, createdById: ctx.user.id } },
      },
    });
    await tx.documentRequest.update({
      where: { id },
      data: { status: "FULFILLED", fulfilledById: d.id, fulfilledAt: new Date() },
    });
    await logActivity(
      { ...ctx, db: tx },
      {
        verb: "docrequest.received",
        entityType: "document_request",
        entityId: id,
        clientRecordId: r.clientRecordId,
        summary: `Received ${d.name}`,
      },
    );
    return { id: d.id };
  });
}
