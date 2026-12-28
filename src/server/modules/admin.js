import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { revokeAllSessions } from "../auth/session";
import { rateLimit } from "../rate-limit";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { sendPasswordReset, sendVerification } from "./auth";
import { planUsage } from "./plan-limits";
import { notify } from "./common";
import { PROFESSION_IDS } from "@/config/site";
import { pageArgs, toPage } from "../api";

export const userFilter = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(["CLIENT", ...PROFESSION_IDS, "SUPER_ADMIN"]).optional(),
  status: z.enum(["PENDING_VERIFICATION", "ACTIVE", "SUSPENDED"]).optional(),
});
export const userPatch = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
  reason: z.string().trim().max(300).optional(), // kept in the audit log, not shown to the person
});
export const userAction = z.object({
  action: z.enum(["SIGN_OUT", "SEND_PASSWORD_RESET", "RESEND_VERIFICATION"]),
});
export const CHECKS = ["QUALIFICATIONS", "REGISTRATION", "DOCUMENTS"];
export const decisionSchema = z.object({
  decision: z.enum(["START_REVIEW", "APPROVE", "REJECT", "REQUEST_INFO", "REVOKE"]),
  note: z.string().trim().max(1000).optional(),
  // What the reviewer looked at and found in order. Approving needs all of them.
  checks: z.array(z.enum(CHECKS)).max(3).default([]),
});
export const verificationFilter = z.object({
  status: z
    .enum(["open", "PENDING", "UNDER_REVIEW", "MORE_INFO_REQUESTED", "APPROVED", "REJECTED"])
    .optional(),
  profession: z.enum(PROFESSION_IDS).optional(),
  q: z.string().trim().max(100).optional(),
});
export const professionalFilter = z.object({
  q: z.string().trim().max(100).optional(),
  profession: z.enum(PROFESSION_IDS).optional(),
  verified: z.enum(["yes", "no"]).optional(),
});
export const auditFilter = z.object({
  action: z.string().max(80).optional(),
  actorId: z.uuid().optional(),
  outcome: z.enum(["allow", "deny", "error"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export async function listUsers(f, page) {
  const rows = await db().user.findMany({
    where: {
      ...(f.role && { role: f.role }),
      ...(f.status && { status: f.status }),
      ...(f.q && {
        OR: [
          { email: { contains: f.q, mode: "insensitive" } },
          { name: { contains: f.q, mode: "insensitive" } },
        ],
      }),
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      emailVerifiedAt: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  return toPage(rows, page.limit);
}

export async function setUserStatus(admin, id, { status, reason }) {
  const target = await db().user.findUnique({ where: { id } });
  if (!target) throw new NotFoundError("User not found");
  if (target.id === admin.user.id)
    throw new ValidationError([{ path: "id", message: "You cannot change your own status" }]);
  if (target.role === "SUPER_ADMIN")
    throw new ValidationError([{ path: "id", message: "Admin accounts cannot be suspended here" }]);
  // Reinstating must not skip email verification for someone who never did it
  if (status === "ACTIVE" && !target.emailVerifiedAt) status = "PENDING_VERIFICATION";
  const user = await db().user.update({ where: { id }, data: { status } });
  if (status === "SUSPENDED") await revokeAllSessions(id);
  await audit({
    action: status === "SUSPENDED" ? "admin.user_suspended" : "admin.user_active",
    actorId: admin.user.id,
    resource: `user:${id}`,
    meta: reason ? { reason } : undefined,
    ip: admin.ip,
    userAgent: admin.userAgent,
  });
  return { id: user.id, status: user.status };
}

/** Everything an administrator may see about one account. Never client records, documents or messages. */
export async function getUser(id) {
  const user = await db().user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      phone: true,
      role: true,
      status: true,
      emailVerifiedAt: true,
      lockedUntil: true,
      createdAt: true,
      professionalProfile: { select: { id: true, slug: true } },
      memberships: { select: { id: true, role: true, workspace: { select: { name: true } } } },
      sessions: { select: { lastUsedAt: true }, orderBy: { lastUsedAt: "desc" } },
    },
  });
  if (!user) throw new NotFoundError("User not found");
  const activity = await db().auditLog.findMany({
    where: { OR: [{ actorId: id }, { resource: `user:${id}` }] },
    select: { id: true, at: true, action: true, outcome: true, ip: true, meta: true },
    orderBy: [{ at: "desc" }, { id: "asc" }],
    take: 20,
  });
  const { sessions, ...rest } = user;
  return { ...rest, sessions: sessions.length, lastSeenAt: sessions[0]?.lastUsedAt ?? null, activity };
}

export async function runUserAction(admin, id, action) {
  const user = await db().user.findUnique({ where: { id } });
  if (!user) throw new NotFoundError("User not found");
  if (user.role === "SUPER_ADMIN")
    throw new ValidationError([{ path: "id", message: "Admin accounts are not managed here" }]);
  if (action === "SIGN_OUT") await revokeAllSessions(id);
  else {
    if (user.status === "SUSPENDED") throw new ConflictError("This account is suspended");
    if (action === "RESEND_VERIFICATION" && user.status !== "PENDING_VERIFICATION")
      throw new ConflictError("This email address is already verified");
    await rateLimit(`admin-mail:user:${id}`, { limit: 5, windowSeconds: 3600 });
    await (action === "RESEND_VERIFICATION" ? sendVerification : sendPasswordReset)(user);
  }
  await audit({
    action: `admin.user_${action.toLowerCase()}`,
    actorId: admin.user.id,
    resource: `user:${id}`,
    ip: admin.ip,
    userAgent: admin.userAgent,
  });
}

const VERIFIED = { some: { status: "APPROVED" } };
export async function listProfessionals(f, page) {
  const contains = { contains: f.q, mode: "insensitive" };
  const rows = await db().professionalProfile.findMany({
    where: {
      ...(f.profession && { profession: f.profession }),
      ...(f.verified && {
        verifications: f.verified === "yes" ? VERIFIED : { none: { status: "APPROVED" } },
      }),
      ...(f.q && {
        OR: [
          { user: { name: contains } },
          { user: { email: contains } },
          { city: contains },
          { registrationNumber: contains },
        ],
      }),
    },
    select: {
      id: true,
      slug: true,
      profession: true,
      city: true,
      isListed: true,
      createdAt: true,
      user: { select: { name: true, email: true, status: true } },
      verifications: { orderBy: { submittedAt: "desc" }, take: 1, select: { status: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  return toPage(rows, page.limit);
}

/** One professional: profile, submissions, and plan and usage of the practice (numbers only). */
export async function getProfessional(id) {
  const profile = await db().professionalProfile.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true, status: true } },
      workspace: { select: { id: true, name: true, createdAt: true } },
      verifications: {
        orderBy: { submittedAt: "desc" },
        select: { id: true, status: true, submittedAt: true, decidedAt: true, registrationBody: true },
      },
    },
  });
  if (!profile) throw new NotFoundError("Professional not found");
  return { ...profile, plan: await planUsage(profile.workspaceId) };
}

const OPEN = ["PENDING", "UNDER_REVIEW"];
export async function listVerifications({ status, profession, q }, page) {
  const contains = { contains: q, mode: "insensitive" };
  const rows = await db().verificationSubmission.findMany({
    where: {
      ...(status && { status: status === "open" ? { in: OPEN } : status }),
      ...(profession && { profile: { profession } }),
      ...(q && {
        OR: [
          { registrationNumber: contains },
          { profile: { user: { name: contains } } },
          { profile: { user: { email: contains } } },
        ],
      }),
    },
    include: {
      profile: {
        select: { slug: true, profession: true, city: true, user: { select: { name: true, email: true } } },
      },
      documents: { select: { fileId: true, label: true } },
    },
    // The queue is first come, first served; what has been decided is most useful newest first
    orderBy: [
      { submittedAt: !status || status === "open" || OPEN.includes(status) ? "asc" : "desc" },
      { id: "asc" },
    ],
    ...pageArgs(page),
  });
  return toPage(rows, page.limit);
}

/** All a reviewer needs for one submission, including earlier ones and who else used the same number. */
export async function getVerification(id) {
  const sub = await db().verificationSubmission.findUnique({
    where: { id },
    include: {
      profile: {
        select: {
          id: true,
          slug: true,
          profession: true,
          city: true,
          state: true,
          qualifications: true,
          experienceYears: true,
          registrationBody: true,
          registrationNumber: true,
          user: { select: { id: true, name: true, email: true, phone: true, status: true, createdAt: true } },
          verifications: {
            orderBy: { submittedAt: "desc" },
            select: {
              id: true,
              status: true,
              submittedAt: true,
              decidedAt: true,
              decisionNote: true,
              registrationBody: true,
              registrationNumber: true,
            },
          },
        },
      },
      documents: {
        select: { fileId: true, label: true, file: { select: { mimeType: true, sizeBytes: true } } },
      },
    },
  });
  if (!sub) throw new NotFoundError("Verification not found");
  const [sameNumber, reviewer] = await Promise.all([
    db().verificationSubmission.findMany({
      where: {
        registrationNumber: { equals: sub.registrationNumber, mode: "insensitive" },
        profileId: { not: sub.profileId },
      },
      select: {
        id: true,
        status: true,
        registrationBody: true,
        profile: { select: { user: { select: { name: true } } } },
      },
      take: 5,
    }),
    sub.decidedById && db().user.findUnique({ where: { id: sub.decidedById }, select: { name: true } }),
  ]);
  const { verifications, ...profile } = sub.profile;
  return {
    ...sub,
    profile,
    reviewer: reviewer?.name ?? null,
    isLatest: verifications[0].id === id,
    history: verifications.filter((v) => v.id !== id),
    sameNumber,
  };
}

const DECISIONS = {
  START_REVIEW: { from: ["PENDING"], to: "UNDER_REVIEW" },
  APPROVE: { from: OPEN, to: "APPROVED", title: "Verification approved: you are verified" },
  REJECT: { from: OPEN, to: "REJECTED", title: "Verification not approved", note: true },
  REQUEST_INFO: {
    from: OPEN,
    to: "MORE_INFO_REQUESTED",
    title: "Verification: more information needed",
    note: true,
  },
  // For when a registration lapses or turns out to be wrong. The profile leaves the directory at once.
  REVOKE: { from: ["APPROVED"], to: "REJECTED", title: "Your verification has been withdrawn", note: true },
};

export async function decideVerification(admin, id, { decision, note, checks = [] }) {
  const d = DECISIONS[decision];
  if (d.note && !note)
    throw new ValidationError([
      { path: "note", message: "Write a note: the professional needs to know why" },
    ]);
  if (decision === "APPROVE" && !CHECKS.every((c) => checks.includes(c)))
    throw new ValidationError([
      { path: "checks", message: "Confirm the qualifications, registration details and documents first" },
    ]);
  const updated = await db().$transaction(async (tx) => {
    const sub = await tx.verificationSubmission.findUnique({ where: { id }, include: { profile: true } });
    if (!sub) throw new NotFoundError("Verification not found");
    const { count } = await tx.verificationSubmission.updateMany({
      where: { id, status: { in: d.from } }, // two administrators at once: the first decision counts
      data: {
        status: d.to,
        decidedAt: d.title ? new Date() : null,
        decidedById: admin.user.id,
        decisionNote: note ?? null,
        ...(decision !== "START_REVIEW" && { checks }),
      },
    });
    if (!count)
      throw new ValidationError([{ path: "id", message: "This submission cannot take that decision now" }]);
    if (decision === "REVOKE")
      await tx.professionalProfile.update({ where: { id: sub.profileId }, data: { isListed: false } });
    return { id, status: d.to, userId: sub.profile.userId };
  });
  await notify(updated.userId, {
    type: "verification.decided",
    title: d.title ?? "Your verification is being reviewed",
    body: note,
    link: "/pro/settings",
  });
  await audit({
    action: `admin.verification_${decision.toLowerCase()}`,
    actorId: admin.user.id,
    resource: `verification:${id}`,
    ip: admin.ip,
    userAgent: admin.userAgent,
  });
  return updated;
}

export async function verificationFile(id, fileId) {
  const doc = await db().verificationDocument.findFirst({
    where: { submissionId: id, fileId },
    include: { file: true },
  });
  if (!doc) throw new NotFoundError("File not found");
  return doc.file;
}

export async function listAudit(f, page) {
  const rows = await db().auditLog.findMany({
    where: {
      ...(f.action && { action: { startsWith: f.action } }),
      ...(f.actorId && { actorId: f.actorId }),
      ...(f.outcome && { outcome: f.outcome }),
      ...((f.from || f.to) && { at: { ...(f.from && { gte: f.from }), ...(f.to && { lte: f.to }) } }),
    },
    include: { actor: { select: { id: true, name: true } } },
    orderBy: [{ at: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  return toPage(rows, page.limit);
}

// Consultations across the platform: metadata only (no messages, notes or documents)
export async function listAllConsultations(page) {
  const rows = await db().consultationRequest.findMany({
    select: {
      id: true,
      status: true,
      startsAt: true,
      createdAt: true,
      workspace: { select: { name: true } },
      clientUser: { select: { name: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  return toPage(rows, page.limit);
}

/** Service requests across the platform: metadata only (no descriptions or responses). */
export async function listAllServiceRequests(page) {
  const rows = await db().serviceRequest.findMany({
    select: {
      id: true,
      profession: true,
      status: true,
      createdAt: true,
      clientUser: { select: { name: true } },
      _count: { select: { offers: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  return toPage(rows, page.limit);
}
