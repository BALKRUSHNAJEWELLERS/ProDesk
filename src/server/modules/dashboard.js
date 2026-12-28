import "server-only";
import { db } from "../db";
import { countOwnWaiting, listOwnWaiting } from "./portal-documents";
import { awaitingClient, clientScope, enquiryScope, recordScope, workScope } from "./common";
import { LISTED } from "./professionals";
import { activityReport } from "./reports";

// Read models for the three dashboards. Each takes an already-authorised actor/ctx (see page-session.js).

export async function clientOverview(userId) {
  const now = new Date();
  const [pendingConsultations, openRequests, appointments, unread, requests, consultations, tasks] =
    await Promise.all([
      db().consultationRequest.count({ where: { clientUserId: userId, status: "PENDING" } }),
      countOwnWaiting({ user: { id: userId } }),
      db().appointment.findMany({
        where: { clientRecord: { clientUserId: userId }, status: "SCHEDULED", endsAt: { gte: now } },
        select: { id: true, title: true, startsAt: true, mode: true, workspace: { select: { name: true } } },
        orderBy: { startsAt: "asc" },
        take: 5,
      }),
      db().notification.count({ where: { userId, readAt: null } }),
      listOwnWaiting({ user: { id: userId } }, 5),
      db().consultationRequest.findMany({
        where: { clientUserId: userId },
        select: {
          id: true,
          status: true,
          startsAt: true,
          createdAt: true,
          service: { select: { name: true } },
          workspace: {
            select: { professionalProfile: { select: { slug: true, user: { select: { name: true } } } } },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      db().task.findMany({
        where: { clientVisible: true, clientRecord: { clientUserId: userId }, status: { not: "DONE" } },
        select: { id: true, title: true, status: true, dueAt: true, workspace: { select: { name: true } } },
        orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
        take: 5,
      }),
    ]);
  return {
    counts: { pendingConsultations, openRequests, upcoming: appointments.length, unread },
    appointments,
    requests,
    consultations,
    tasks,
  };
}

export async function myProfessionals(userId) {
  const records = await db().clientRecord.findMany({
    where: { clientUserId: userId, status: "ACTIVE" },
    select: {
      id: true,
      createdAt: true,
      workspace: {
        select: {
          name: true,
          professionalProfile: {
            select: { slug: true, profession: true, city: true, user: { select: { name: true } } },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return records.map((r) => ({
    id: r.id,
    since: r.createdAt,
    workspace: r.workspace.name,
    pro: r.workspace.professionalProfile,
  }));
}

export async function proOverview(ctx) {
  const now = new Date();
  const weekAhead = new Date(now.getTime() + 7 * 86400_000);
  const [
    clients,
    openTasks,
    weekAppointments,
    pendingConsultations,
    openRequests,
    toReview,
    consultations,
    appointments,
    tasks,
    verification,
  ] = await Promise.all([
    ctx.db.clientRecord.count({ where: { status: "ACTIVE", ...clientScope(ctx) } }),
    ctx.db.task.count({ where: { status: { not: "DONE" }, ...workScope(ctx) } }),
    ctx.db.appointment.count({
      where: { status: "SCHEDULED", startsAt: { gte: now, lte: weekAhead }, ...workScope(ctx) },
    }),
    db().consultationRequest.count({
      where: { workspaceId: ctx.workspaceId, status: "PENDING", ...enquiryScope(ctx) },
    }),
    ctx.db.documentRequest.count({ where: { ...awaitingClient, ...recordScope(ctx) } }),
    ctx.db.document.count({ where: { reviewStatus: "PENDING", deletedAt: null, ...recordScope(ctx) } }),
    db().consultationRequest.findMany({
      where: { workspaceId: ctx.workspaceId, status: "PENDING", ...enquiryScope(ctx) },
      select: {
        id: true,
        message: true,
        startsAt: true,
        createdAt: true,
        clientUser: { select: { name: true } },
        service: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 5,
    }),
    ctx.db.appointment.findMany({
      where: { status: "SCHEDULED", startsAt: { gte: now }, ...workScope(ctx) },
      select: {
        id: true,
        title: true,
        startsAt: true,
        mode: true,
        clientRecord: { select: { displayName: true } },
      },
      orderBy: { startsAt: "asc" },
      take: 5,
    }),
    ctx.db.task.findMany({
      where: { status: { not: "DONE" }, ...workScope(ctx) },
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        dueAt: true,
        clientRecord: { select: { displayName: true } },
      },
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
      take: 6,
    }),
    ctx.profile.workspaceId === ctx.workspaceId ? latestVerification(ctx.profile.id) : null,
  ]);
  return {
    counts: { clients, openTasks, weekAppointments, pendingConsultations, openRequests, toReview },
    consultations,
    appointments,
    tasks,
    verification,
  };
}

/** Latest verification submission for a profile, or null (= not submitted yet). */
export const latestVerification = (profileId) =>
  db().verificationSubmission.findFirst({
    where: { profileId },
    orderBy: { submittedAt: "desc" },
    select: {
      id: true,
      status: true,
      submittedAt: true,
      decidedAt: true,
      decisionNote: true,
      registrationBody: true,
    },
  });

export async function adminOverview() {
  const now = new Date();
  const week = new Date(+now - 7 * 86400_000);
  const [
    users,
    signups,
    clients,
    pros,
    verified,
    listed,
    queue,
    consultationsWaiting,
    upcoming,
    services,
    categories,
    newItr,
    recent,
    activity,
  ] = await Promise.all([
    db().user.count(),
    db().user.count({ where: { createdAt: { gte: week } } }),
    db().user.count({ where: { role: "CLIENT" } }),
    db().professionalProfile.count(),
    db().professionalProfile.count({ where: { verifications: { some: { status: "APPROVED" } } } }),
    db().professionalProfile.count({ where: LISTED }),
    db().verificationSubmission.groupBy({
      by: ["status"],
      where: { status: { in: ["PENDING", "UNDER_REVIEW"] } },
      _count: { _all: true },
    }),
    db().consultationRequest.count({ where: { status: "PENDING" } }),
    db().appointment.count({ where: { status: "SCHEDULED", startsAt: { gte: now } } }),
    db().service.count({ where: { isActive: true } }),
    db().category.count({ where: { isActive: true } }),
    db().itrEnquiry.count({ where: { status: "NEW" } }),
    db().verificationSubmission.findMany({
      where: { status: { in: ["PENDING", "UNDER_REVIEW"] } },
      select: {
        id: true,
        status: true,
        submittedAt: true,
        registrationBody: true,
        profile: { select: { profession: true, user: { select: { name: true } } } },
      },
      orderBy: { submittedAt: "asc" },
      take: 6,
    }),
    activityReport({ days: 30 }, now),
  ]);
  const waiting = Object.fromEntries(queue.map((q) => [q.status, q._count._all]));
  const pendingVerifications = waiting.PENDING ?? 0;
  const underReview = waiting.UNDER_REVIEW ?? 0;
  return {
    counts: {
      users,
      signups,
      clients,
      pros,
      verified,
      listed,
      pendingVerifications,
      underReview,
      pendingApprovals: pendingVerifications + underReview,
      consultations: activity.consultations.total,
      consultationsWaiting,
      upcoming,
      services,
      categories,
      newItr,
    },
    recent,
    activity,
  };
}
