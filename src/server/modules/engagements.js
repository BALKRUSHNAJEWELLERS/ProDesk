import "server-only";
import { z } from "zod";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { mergeChecklist, patchOf, titles } from "../schema";
import { logActivity, notify, recordScope, requireClient, requireMember } from "./common";
import { runTemplate } from "./workflows";

const fields = z.object({
  name: z.string().trim().min(2).max(160),
  fee: z.number().int().min(0).max(100_000_000).nullable().optional(),
  deliverables: titles(30).default([]),
  dueAt: z.coerce.date().nullable().optional(),
});
export const engagementCreate = z.object({
  offeringId: z.uuid(),
  fee: fields.shape.fee, // overrides the standard fee for this client
  dueAt: fields.shape.dueAt,
  startWorkflow: z.boolean().default(false), // run the workflow attached to the service
});
export const engagementPatch = patchOf(fields).extend({
  status: z.enum(["NOT_STARTED", "IN_PROGRESS", "ON_HOLD", "COMPLETED", "CANCELLED"]).optional(),
});
export const workflowStart = z.object({
  templateId: z.uuid(),
  clientRecordId: z.uuid(),
  startDate: z.coerce.date().default(() => new Date()),
  assigneeId: z.uuid().optional(),
  clientServiceId: z.uuid().optional(),
});

/** One message for a batch of requests rather than one per document. */
export async function notifyDocumentRequests(rec, count) {
  if (count && rec.clientUserId)
    await notify(rec.clientUserId, {
      type: "document.requested",
      title: count === 1 ? "A document was requested" : `${count} documents were requested`,
      link: "/client/document-requests",
    });
}

/** Give a client a service (copying its name, fee and deliverables) and/or start a workflow. */
export async function assignInTx(tx, ctx, clientRecordId, input) {
  let engagement = null;
  let { templateId } = input;
  if (input.offeringId) {
    const o = await tx.workspaceService.findFirst({
      where: { id: input.offeringId, status: "ACTIVE" },
      include: { service: { select: { name: true } } },
    });
    if (!o)
      throw new ValidationError([{ path: "offeringId", message: "Choose one of your active services" }]);
    if (input.startWorkflow) templateId ??= o.templateId;
    engagement = await tx.clientService.create({
      data: {
        clientRecordId,
        workspaceServiceId: o.id,
        name: o.name ?? o.service.name,
        fee: input.fee === undefined ? o.priceFrom : input.fee,
        deliverables: o.deliverables.map((title) => ({ title, done: false })),
        dueAt: input.dueAt,
        status: templateId ? "IN_PROGRESS" : "NOT_STARTED",
        createdById: ctx.user.id,
      },
    });
    await tx.activityLog.create({
      data: {
        actorId: ctx.user.id,
        verb: "service.assigned",
        entityType: "client_service",
        entityId: engagement.id,
        clientRecordId,
        summary: `Assigned service ${engagement.name}`,
      },
    });
  }
  if (!templateId) return { engagement, created: 0, requested: 0 };
  const tpl = await tx.taskTemplate.findFirst({ where: { id: templateId } });
  if (!tpl) throw new NotFoundError("Template not found");
  const run = await runTemplate(tx, ctx, tpl, {
    clientRecordId,
    clientServiceId: engagement?.id ?? input.clientServiceId,
    startDate: input.startDate ?? new Date(),
    assigneeId: input.assigneeId,
  });
  return { engagement, ...run };
}

export async function assignService(ctx, clientRecordId, input) {
  const rec = await requireClient(ctx, clientRecordId);
  const r = await ctx.db.$transaction((tx) => assignInTx(tx, ctx, clientRecordId, input));
  await notifyDocumentRequests(rec, r.requested);
  return r.engagement;
}

export async function startWorkflow(ctx, { clientRecordId, ...input }) {
  const rec = await requireClient(ctx, clientRecordId);
  if (input.assigneeId) await requireMember(ctx, input.assigneeId);
  if (input.clientServiceId) await requireEngagement(ctx, input.clientServiceId, clientRecordId);
  const r = await ctx.db.$transaction((tx) => assignInTx(tx, ctx, clientRecordId, input));
  if (input.assigneeId && input.assigneeId !== ctx.user.id)
    await notify(input.assigneeId, {
      type: "task.assigned",
      title: `Workflow assigned: ${r.workflow.name}`,
      link: "/pro/tasks",
    });
  await notifyDocumentRequests(rec, r.requested);
  return { created: r.created, workflowId: r.workflow.id };
}

export const listEngagements = (ctx, clientRecordId) =>
  ctx.db.clientService.findMany({
    where: { clientRecordId, ...recordScope(ctx) },
    include: { tasks: { select: { status: true } }, offering: { select: { templateId: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });

export async function requireEngagement(ctx, id, clientRecordId, client = ctx.db) {
  const e = await client.clientService.findFirst({
    where: { id, ...recordScope(ctx), ...(clientRecordId && { clientRecordId }) },
  });
  if (!e) throw new NotFoundError("Service not found");
  return e;
}

/** Load the row under a lock, change it, write it back. */
async function change(ctx, id, fn) {
  return ctx.db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM client_services WHERE id = ${id} FOR UPDATE`;
    const before = await requireEngagement(ctx, id, undefined, tx);
    return { before, after: await tx.clientService.update({ where: { id }, data: fn(before) }) };
  });
}

export async function updateEngagement(ctx, id, input) {
  const { before, after } = await change(ctx, id, (e) => {
    const data = { ...input };
    if (input.deliverables) data.deliverables = mergeChecklist(input.deliverables, e.deliverables);
    const status = input.status ?? e.status;
    if (status === "COMPLETED" && (data.deliverables ?? e.deliverables).some((d) => !d.done))
      throw new ConflictError(
        "Tick every deliverable before completing this service",
        "checklist_incomplete",
      );
    if (status !== e.status) data.completedAt = status === "COMPLETED" ? new Date() : null;
    return data;
  });
  const moved = after.status !== before.status;
  await logActivity(ctx, {
    verb: moved ? "service.status" : "service.updated",
    entityType: "client_service",
    entityId: id,
    clientRecordId: after.clientRecordId,
    summary: moved
      ? `${after.name}: ${after.status.toLowerCase().replaceAll("_", " ")}`
      : `Updated service ${after.name}`,
  });
  return after;
}

export async function tickDeliverable(ctx, id, { index, done }) {
  const { after } = await change(ctx, id, (e) => {
    if (e.status === "COMPLETED" || e.status === "CANCELLED")
      throw new ConflictError("Reopen this service to change its deliverables");
    if (!e.deliverables[index]) throw new NotFoundError("Deliverable not found");
    return { deliverables: e.deliverables.map((d, i) => (i === index ? { ...d, done } : d)) };
  });
  return after;
}
