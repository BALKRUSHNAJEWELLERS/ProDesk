import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { rateLimit } from "../rate-limit";
import { ConflictError, NotFoundError } from "../errors";
import { pageArgs, toPage } from "../api";
import { phone } from "./auth";
import { LISTED } from "./professionals";
import { notifyAdmins, notifyWorkspace } from "./common";
import { requireSetting } from "./settings";
import { financialYears } from "@/lib/financial-year";
import { ITR_SOURCES } from "@/lib/itr";
import { isInformational, professions } from "@/config/site";

export const itrCreate = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  phone: phone.optional(),
  financialYear: z.string().refine((v) => financialYears().includes(v), "Choose a financial year"),
  incomeSources: z
    .array(z.enum(ITR_SOURCES.map(([id]) => id)))
    .max(6)
    .default([]),
  message: z.string().trim().max(2000).optional(),
  professionalSlug: z.string().max(100).optional(),
  consent: z.literal(true, { error: "Please agree so that we may contact you" }),
});
export const itrPatch = z.object({ status: z.enum(["CONTACTED", "CLOSED"]) });
export const itrAdminPatch = z
  .object({
    workspaceId: z.uuid().optional(),
    status: z.enum(["NEW", "CONTACTED", "CLOSED"]).optional(),
    adminNote: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Nothing to change");
const status = z.enum(["NEW", "ASSIGNED", "CONTACTED", "CLOSED"]);
export const itrFilter = z.object({ status: status.optional() });
export const itrAdminFilter = z.object({
  status: status.optional(),
  year: z
    .string()
    .regex(/^20\d\d-\d\d$/)
    .optional(),
  q: z.string().trim().max(100).optional(),
  pool: z.enum(["0", "1"]).optional(), // 1: only those not passed to a professional
});

const PRO_LINK = "/pro/itr-enquiries";

/** Public lead form. Routed to the chosen professional when given, otherwise left for admin assignment. */
export async function createEnquiry(input, { ip }) {
  await rateLimit(`itr:ip:${ip ?? "unknown"}`, { limit: 5, windowSeconds: 3600 });
  await requireSetting("itrInterest", "We are not taking ITR enquiries at the moment.");
  let workspaceId = null;
  if (input.professionalSlug) {
    const p = await db().professionalProfile.findFirst({
      where: { slug: input.professionalSlug, ...LISTED },
      select: { workspaceId: true },
    });
    workspaceId = p?.workspaceId ?? null;
  }
  const { professionalSlug, consent, ...data } = input;
  const e = await db().itrEnquiry.create({
    data: { ...data, consentAt: new Date(), workspaceId, status: workspaceId ? "ASSIGNED" : "NEW" },
  });
  if (workspaceId)
    await notifyWorkspace(workspaceId, { type: "itr.received", title: "New ITR enquiry", link: PRO_LINK });
  else
    await notifyAdmins({
      type: "itr.received",
      title: "New interest in ITR filing",
      body: `Financial year ${input.financialYear}`,
      link: "/admin/itr",
    });
  return { id: e.id };
}

export async function listWorkspaceEnquiries(ctx, f, page) {
  const rows = await db().itrEnquiry.findMany({
    where: { workspaceId: ctx.workspaceId, ...(f.status && { status: f.status }) },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      financialYear: true,
      incomeSources: true,
      message: true,
      status: true,
      createdAt: true,
    }, // not the administrator's note
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  return toPage(rows, page.limit);
}
export async function updateEnquiry(ctx, id, { status }) {
  const { count } = await db().itrEnquiry.updateMany({
    where: { id, workspaceId: ctx.workspaceId },
    data: { status },
  });
  if (!count) throw new NotFoundError("Enquiry not found");
}

// ----- Administrators -----

/** Enquiries, newest first. */
export async function listEnquiries(f, page) {
  const contains = { contains: f.q, mode: "insensitive" };
  const rows = await db().itrEnquiry.findMany({
    where: {
      ...(f.status && { status: f.status }),
      ...(f.year && { financialYear: f.year }),
      ...(f.pool === "1" && { workspaceId: null }),
      ...(f.q && { OR: [{ name: contains }, { email: contains }, { phone: contains }] }),
    },
    include: {
      workspace: {
        select: { name: true, professionalProfile: { select: { user: { select: { name: true } } } } },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  return toPage(rows, page.limit);
}

export async function enquirySummary() {
  const [byStatus, byYear, lastWeek] = await Promise.all([
    db().itrEnquiry.groupBy({ by: ["status"], _count: { _all: true } }),
    db().itrEnquiry.groupBy({
      by: ["financialYear"],
      _count: { _all: true },
      orderBy: { financialYear: "desc" },
    }),
    db().itrEnquiry.count({ where: { createdAt: { gte: new Date(Date.now() - 7 * 86400_000) } } }),
  ]);
  return {
    total: byStatus.reduce((n, r) => n + r._count._all, 0),
    lastWeek,
    byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
    byYear: byYear.map((r) => ({ year: r.financialYear, count: r._count._all })),
  };
}

// Conduct rules restrict soliciting work for advocates and lawyers, so leads are not passed to them
const CAN_RECEIVE = {
  ...LISTED,
  acceptingClients: true,
  profession: { in: professions.filter((p) => !isInformational(p.id)).map((p) => p.id) },
};
/** Practices an enquiry can be passed to: listed, verified, active and accepting clients. */
export const enquiryRecipients = () =>
  db().professionalProfile.findMany({
    where: CAN_RECEIVE,
    select: { workspaceId: true, profession: true, city: true, user: { select: { name: true } } },
    orderBy: { user: { name: "asc" } },
    take: 500,
  });

export async function updateEnquiryAsAdmin(admin, id, { workspaceId, status: to, adminNote }) {
  const before = await db().itrEnquiry.findUnique({ where: { id } });
  if (!before) throw new NotFoundError("Enquiry not found");
  if (workspaceId) {
    if (!(await db().professionalProfile.findFirst({ where: { workspaceId, ...CAN_RECEIVE } })))
      throw new ConflictError("Choose a verified, listed professional who is accepting clients");
    if (!before.consentAt) throw new ConflictError("This person has not agreed to being passed on");
  }
  if (to && before.workspaceId)
    throw new ConflictError("This enquiry is with a professional, who now keeps its status");
  const { count } = await db().itrEnquiry.updateMany({
    where: { id, ...(workspaceId && { workspaceId: null }) },
    data: { adminNote, ...(to && { status: to }), ...(workspaceId && { workspaceId, status: "ASSIGNED" }) },
  });
  if (!count) throw new ConflictError("Another administrator has already passed this on");
  if (workspaceId)
    await notifyWorkspace(workspaceId, {
      type: "itr.received",
      title: "New ITR enquiry passed to you",
      link: PRO_LINK,
    });
  await audit({
    action: workspaceId ? "admin.itr_assign" : "admin.itr_update",
    actorId: admin.user.id,
    workspaceId,
    resource: `itr:${id}`,
    meta: to && { status: to },
    ip: admin.ip,
    userAgent: admin.userAgent,
  });
}

/** Removes the person's details for good, e.g. because they asked for it. */
export async function deleteEnquiry(admin, id) {
  const { count } = await db().itrEnquiry.deleteMany({ where: { id } });
  if (!count) throw new NotFoundError("Enquiry not found");
  await audit({
    action: "admin.itr_delete",
    actorId: admin.user.id,
    resource: `itr:${id}`,
    ip: admin.ip,
    userAgent: admin.userAgent,
  });
}
