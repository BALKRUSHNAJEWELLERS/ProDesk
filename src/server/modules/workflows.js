import "server-only";
import { z } from "zod";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { titles } from "../schema";
import { starterTemplates } from "@/data/workflow-templates";
import { endOfDay, istDate } from "@/lib/dates";
import { CATEGORY_IDS, requestState } from "@/lib/documents";
import { recordScope } from "./common";
import { withDocument } from "./document-requests";

/*
 * A template is an ordered list of steps. Running it for a client creates one Workflow that groups
 *   TASK              -> a task for the team, optionally with a checklist
 *   DOCUMENT_REQUEST  -> a request the client can answer from their portal
 */
const step = z.object({
  kind: z.enum(["TASK", "DOCUMENT_REQUEST"]).default("TASK"),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional(),
  category: z.enum(CATEGORY_IDS).optional(), // document requests only
  offsetDays: z.number().int().min(0).max(730).default(0),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  checklist: titles(30).optional(),
  clientVisible: z.boolean().optional(),
  notifyClient: z.boolean().optional(),
});
export const templateCreate = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  items: z.array(step).min(1, "Add at least one step").max(50),
});
export const templatePatch = templateCreate.partial(); // no top-level defaults, so nothing is reset
export const starterInput = z.object({ key: z.enum(starterTemplates.map((t) => t.key)) });

export const listTemplates = (ctx) => ctx.db.taskTemplate.findMany({ orderBy: { name: "asc" } });

export async function getTemplate(ctx, id) {
  const t = await ctx.db.taskTemplate.findFirst({ where: { id } });
  if (!t) throw new NotFoundError("Template not found");
  return t;
}
async function checkName(ctx, name, exceptId) {
  if (
    name &&
    (await ctx.db.taskTemplate.findFirst({ where: { name, ...(exceptId && { id: { not: exceptId } }) } }))
  )
    throw new ValidationError([{ path: "name", message: "You already have a template with this name" }]);
}
export async function createTemplate(ctx, input) {
  await checkName(ctx, input.name);
  return ctx.db.taskTemplate.create({ data: { ...input, createdById: ctx.user.id } });
}
/** Edits apply to future runs only; workflows already started keep their own tasks. */
export async function updateTemplate(ctx, id, input) {
  await getTemplate(ctx, id);
  await checkName(ctx, input.name, id);
  return ctx.db.taskTemplate.update({ where: { id }, data: input });
}
export async function deleteTemplate(ctx, id) {
  const { count } = await ctx.db.taskTemplate.deleteMany({ where: { id } });
  if (!count) throw new NotFoundError("Template not found");
}
/** Copy a built-in template into the workspace, where it can be edited freely. */
export async function addStarter(ctx, { key }) {
  const { name, description, items } = starterTemplates.find((t) => t.key === key);
  if (await ctx.db.taskTemplate.findFirst({ where: { name } }))
    throw new ConflictError("You already have this template");
  return createTemplate(ctx, templateCreate.parse({ name, description, items }));
}

/** Create the tasks and document requests of one run. Caller has checked the client and assignee. */
export async function runTemplate(tx, ctx, tpl, { clientRecordId, clientServiceId, startDate, assigneeId }) {
  const wf = await tx.workflow.create({
    data: {
      clientRecordId,
      clientServiceId,
      templateId: tpl.id,
      name: tpl.name,
      createdById: ctx.user.id,
    },
  });
  const due = (s) => endOfDay(istDate(startDate.getTime() + (s.offsetDays ?? 0) * 86400_000));
  const steps = tpl.items.map((s, position) => ({ ...s, position }));
  const tasks = steps
    .filter((s) => s.kind !== "DOCUMENT_REQUEST")
    .map((s) => ({
      clientRecordId,
      clientServiceId,
      workflowId: wf.id,
      templateId: tpl.id,
      assigneeId,
      position: s.position,
      title: s.title,
      description: s.description,
      priority: s.priority ?? "MEDIUM",
      dueAt: due(s),
      ...(s.checklist?.length && { checklist: s.checklist.map((title) => ({ title, done: false })) }),
      clientVisible: s.clientVisible ?? false,
      notifyClient: s.notifyClient ?? false,
      createdById: ctx.user.id,
    }));
  const requests = steps
    .filter((s) => s.kind === "DOCUMENT_REQUEST")
    .map((s) => ({
      clientRecordId,
      workflowId: wf.id,
      position: s.position,
      title: s.title,
      description: s.description,
      category: s.category ?? "OTHER",
      dueAt: due(s),
      createdById: ctx.user.id,
    }));
  if (tasks.length) await tx.task.createMany({ data: tasks });
  if (requests.length) await tx.documentRequest.createMany({ data: requests });
  await tx.activityLog.create({
    data: {
      actorId: ctx.user.id,
      verb: "workflow.started",
      entityType: "workflow",
      entityId: wf.id,
      clientRecordId,
      summary: `Started ${tpl.name} (${steps.length} steps)`,
    },
  });
  return { workflow: wf, created: steps.length, requested: requests.length };
}

/** Workflows of one client with every step in order and progress. Cancelled requests do not count. */
export async function listWorkflows(ctx, clientRecordId) {
  const rows = await ctx.db.workflow.findMany({
    where: { clientRecordId, ...recordScope(ctx) },
    include: {
      tasks: { orderBy: [{ position: "asc" }, { id: "asc" }] },
      documentRequests: { include: withDocument, orderBy: [{ position: "asc" }, { id: "asc" }] },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 50,
  });
  return rows.map(({ tasks, documentRequests, ...w }) => {
    const steps = [
      ...tasks.map((t) => ({ ...t, kind: "TASK", finished: t.status === "DONE" })),
      ...documentRequests
        .filter((r) => r.status !== "CANCELLED")
        .map((r) => {
          const state = requestState(r);
          // A file has to arrive and not be rejected; checking it is usually a step of its own
          return {
            ...r,
            state,
            kind: "DOCUMENT_REQUEST",
            finished: state !== "OPEN" && state !== "REJECTED",
          };
        }),
    ].sort((a, b) => a.position - b.position);
    return { ...w, steps, done: steps.filter((s) => s.finished).length, total: steps.length };
  });
}
