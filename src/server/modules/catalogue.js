import "server-only";
import { z } from "zod";
import { db } from "../db";
import { NotFoundError, ValidationError } from "../errors";
import { patchOf, titles } from "../schema";

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .max(60);

export const categoryCreate = z.object({
  slug,
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  listingMode: z.enum(["STANDARD", "INFORMATIONAL"]).default("STANDARD"),
  sortOrder: z.number().int().default(0),
});
export const categoryPatch = patchOf(categoryCreate).extend({ isActive: z.boolean().optional() });
export const serviceCreate = z.object({
  categoryId: z.uuid(),
  slug,
  name: z.string().trim().min(2).max(120),
  summary: z.string().trim().max(500).optional(),
});
export const servicePatch = patchOf(serviceCreate).extend({ isActive: z.boolean().optional() });
const offeringFields = z.object({
  serviceId: z.uuid().optional(), // a catalogue service; leave out for the practice's own service
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  priceFrom: z.number().int().min(0).max(10_000_000).nullable().optional(),
  deliverables: titles(30).default([]),
  status: z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]).default("ACTIVE"),
  templateId: z.uuid().nullable().optional(),
  isListed: z.boolean().optional(),
});
export const offeringCreate = offeringFields.refine((v) => v.serviceId || v.name, {
  path: ["name"],
  message: "Choose a catalogue service or enter a name",
});
export const offeringPatch = patchOf(offeringFields.omit({ serviceId: true }));

export const listCategories = () =>
  db().category.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
export const listServices = (categorySlug) =>
  db().service.findMany({
    where: { isActive: true, ...(categorySlug && { category: { slug: categorySlug } }) },
    include: { category: { select: { slug: true, name: true, listingMode: true } } },
    orderBy: { name: "asc" },
  });

async function activeService(serviceId) {
  const s = await db().service.findFirst({ where: { id: serviceId, isActive: true } });
  if (!s) throw new ValidationError([{ path: "serviceId", message: "Unknown service" }]);
  return s;
}

export const offeringName = (o) => o.name ?? o.service?.name ?? "Service";

export async function listOfferings(ctx, { status } = {}) {
  const rows = await ctx.db.workspaceService.findMany({
    where: status ? { status } : {},
    include: {
      service: { select: { name: true, slug: true } },
      template: { select: { id: true, name: true } },
      _count: {
        select: { engagements: { where: { status: { in: ["NOT_STARTED", "IN_PROGRESS", "ON_HOLD"] } } } },
      },
    },
    orderBy: { id: "asc" },
  });
  return rows
    .map(({ _count, ...o }) => ({ ...o, title: offeringName(o), activeClients: _count.engagements }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

async function checkTemplate(ctx, templateId) {
  if (templateId && !(await ctx.db.taskTemplate.findFirst({ where: { id: templateId } })))
    throw new ValidationError([{ path: "templateId", message: "Unknown workflow template" }]);
}

export async function addOffering(ctx, input) {
  await checkTemplate(ctx, input.templateId);
  if (input.serviceId) {
    await activeService(input.serviceId);
    if (await ctx.db.workspaceService.findFirst({ where: { serviceId: input.serviceId } }))
      throw new ValidationError([{ path: "serviceId", message: "You already offer this service" }]);
  }
  // Only catalogue services that are on offer can be listed (also enforced by a database constraint)
  const listable = Boolean(input.serviceId) && input.status === "ACTIVE";
  return ctx.db.workspaceService.create({
    data: { ...input, isListed: listable && input.isListed !== false },
  });
}
export async function updateOffering(ctx, id, input) {
  const before = await ctx.db.workspaceService.findFirst({ where: { id } });
  if (!before) throw new NotFoundError("Service not found");
  await checkTemplate(ctx, input.templateId);
  const listable = Boolean(before.serviceId) && (input.status ?? before.status) === "ACTIVE";
  if (input.isListed && !listable)
    throw new ValidationError([
      {
        path: "isListed",
        message: before.serviceId
          ? "Only active services can be shown on your profile"
          : "Only catalogue services can be shown on your public profile",
      },
    ]);
  return ctx.db.workspaceService.update({
    where: { id },
    data: { ...input, isListed: listable && (input.isListed ?? before.isListed) },
  });
}
/** Removing an offering keeps work already assigned to clients (it holds its own copy). */
export async function removeOffering(ctx, id) {
  const { count } = await ctx.db.workspaceService.deleteMany({ where: { id } });
  if (!count) throw new NotFoundError("Service not found");
}
