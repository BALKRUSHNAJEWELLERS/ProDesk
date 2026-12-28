import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { rateLimit } from "../rate-limit";
import { AppError, NotFoundError, ValidationError } from "../errors";
import { pageArgs, toPage } from "../api";
import { fmtDateTime } from "@/lib/format";
import { MAX_DAYS_AHEAD } from "@/lib/slots";
import {
  assertFree,
  enquiryScope,
  ensureClientRecord,
  lockCalendar,
  notify,
  notifyPractice,
  notifyWorkspace,
} from "./common";
import { findOpenSlot } from "./availability";
import { INFORMATIONAL, LISTED } from "./professionals";

/*
 * Booking life cycle
 *   PENDING  --professional accepts, or client accepts the professional's suggested time--> ACCEPTED
 *   PENDING  --> DECLINED (professional) | CANCELLED (client)
 *   ACCEPTED --> COMPLETED | NO_SHOW (professional, once started) | CANCELLED (either side)
 * Rescheduling is a proposal (proposedStartsAt/By) laid over the current state: the agreed time stays in
 * force until the other side accepts. Every transition locks the request row, then the calendar.
 */
const mode = z.enum(["VIDEO", "IN_PERSON", "PHONE"]);
const note = z.string().trim().max(500).optional();

export const consultationCreate = z.object({
  professionalSlugs: z.array(z.string().min(1).max(100)).min(1).max(3),
  serviceSlug: z.string().max(80).optional(),
  message: z.string().trim().max(2000).optional(),
  startsAt: z.coerce.date().optional(), // must be one of the professional's open slots
  mode: mode.optional(),
});
const shared = [
  z.object({ action: z.literal("CANCEL"), note }),
  z.object({ action: z.literal("PROPOSE_TIME"), startsAt: z.coerce.date(), note }),
  z.object({ action: z.literal("ACCEPT_TIME") }),
  z.object({ action: z.literal("DECLINE_TIME"), note }),
];
export const clientAction = z.discriminatedUnion("action", shared);
export const proAction = z.discriminatedUnion("action", [
  ...shared,
  z.object({ action: z.literal("ACCEPT") }),
  z.object({ action: z.literal("DECLINE"), note }),
  z.object({ action: z.literal("COMPLETE") }),
  z.object({ action: z.literal("NO_SHOW") }),
]);
export const statusFilter = z.object({
  status: z.enum(["PENDING", "ACCEPTED", "DECLINED", "CANCELLED", "COMPLETED", "NO_SHOW"]).optional(),
});

const conflict = (message, code = "invalid_state") => new AppError(message, { status: 409, code });
const slotGone = () =>
  new AppError("That time is no longer available. Choose another slot.", {
    status: 409,
    code: "slot_taken",
    details: [{ path: "startsAt", message: "That time is no longer available. Choose another slot." }],
  });

export async function createConsultation(actor, input) {
  if (actor.user.role !== "CLIENT")
    throw new AppError("Only client accounts can request consultations", { status: 403, code: "forbidden" });
  await rateLimit(`consult:user:${actor.user.id}`, { limit: 10, windowSeconds: 86400 });
  const slugs = [...new Set(input.professionalSlugs)];
  const profiles = await db().professionalProfile.findMany({
    where: { slug: { in: slugs }, ...LISTED },
    select: {
      id: true,
      workspaceId: true,
      userId: true,
      profession: true,
      feeFrom: true,
      consultationMinutes: true,
      acceptingClients: true,
    },
  });
  if (profiles.length !== slugs.length)
    throw new ValidationError([
      { path: "professionalSlugs", message: "One or more professionals are not available" },
    ]);
  if (profiles.some((p) => !p.acceptingClients))
    throw conflict("This professional is not taking new clients right now", "not_accepting");
  let serviceId;
  if (input.serviceSlug) {
    serviceId = (await db().service.findFirst({ where: { slug: input.serviceSlug, isActive: true } }))?.id;
    if (!serviceId) throw new ValidationError([{ path: "serviceSlug", message: "Unknown service" }]);
  }
  const slots = await Promise.all(
    profiles.map((p) => (input.startsAt ? findOpenSlot(p, input.startsAt) : null)),
  );
  if (input.startsAt && slots.some((s) => !s)) throw slotGone();

  const groupId = crypto.randomUUID();
  const rows = await db().$transaction(async (tx) => {
    // One client's submissions run one at a time, so a double click cannot create two requests
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"consult:" + actor.user.id}, 0))`;
    const open = await tx.consultationRequest.findFirst({
      where: {
        clientUserId: actor.user.id,
        workspaceId: { in: profiles.map((p) => p.workspaceId) },
        status: "PENDING",
      },
      select: { id: true },
    });
    if (open)
      throw conflict("You already have a request waiting for this professional's reply", "already_requested");
    const made = [];
    for (const [i, p] of profiles.entries())
      made.push(
        await tx.consultationRequest.create({
          data: {
            workspaceId: p.workspaceId,
            groupId,
            clientUserId: actor.user.id,
            serviceId,
            message: input.message,
            mode: input.mode,
            startsAt: slots[i]?.startsAt,
            endsAt: slots[i]?.endsAt,
            feeQuoted: INFORMATIONAL.has(p.profession) ? null : p.feeFrom,
          },
        }),
      );
    return made;
  });
  for (const r of rows)
    await notifyWorkspace(r.workspaceId, {
      type: "consultation.requested",
      title: "New consultation request",
      body: r.startsAt ? `Requested time: ${fmtDateTime(r.startsAt)}` : undefined,
      link: "/pro/consultations",
    });
  await audit({
    action: "consultation.create",
    actorId: actor.user.id,
    resource: `group:${groupId}`,
    ip: actor.ip,
    userAgent: actor.userAgent,
  });
  return rows;
}

const NO_PROPOSAL = { proposedStartsAt: null, proposedEndsAt: null, proposedBy: null };
const bookingView = (c) => ({
  id: c.id,
  groupId: c.groupId,
  status: c.status,
  message: c.message,
  startsAt: c.startsAt,
  endsAt: c.endsAt,
  mode: c.mode,
  feeQuoted: c.feeQuoted,
  proposedStartsAt: c.proposedStartsAt,
  proposedBy: c.proposedBy,
  responseNote: c.responseNote,
  meetingLink: c.status === "ACCEPTED" ? (c.appointment?.meetingLink ?? null) : null,
  location: c.status === "ACCEPTED" ? (c.appointment?.location ?? null) : null,
  createdAt: c.createdAt,
  respondedAt: c.respondedAt,
  service: c.service?.name ?? null,
});
const APPT = { select: { id: true, meetingLink: true, location: true } };

export async function listOwnConsultations(actor, f, page) {
  const rows = await db().consultationRequest.findMany({
    where: { clientUserId: actor.user.id, ...(f.status && { status: f.status }) },
    include: {
      service: { select: { name: true } },
      appointment: APPT,
      workspace: {
        select: {
          professionalProfile: {
            select: { slug: true, profession: true, user: { select: { name: true } } },
          },
        },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return {
    ...p,
    items: p.items.map((c) => {
      const pro = c.workspace?.professionalProfile;
      return {
        ...bookingView(c),
        professional: pro ? { slug: pro.slug, name: pro.user.name, profession: pro.profession } : null,
      };
    }),
  };
}

export async function listWorkspaceConsultations(ctx, f, page) {
  const rows = await db().consultationRequest.findMany({
    where: { workspaceId: ctx.workspaceId, ...enquiryScope(ctx), ...(f.status && { status: f.status }) },
    include: {
      clientUser: { select: { id: true, name: true, email: true } },
      service: { select: { name: true } },
      appointment: APPT,
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return {
    ...p,
    items: p.items.map((c) => ({
      ...bookingView(c),
      clientUser: {
        id: c.clientUser.id,
        name: c.clientUser.name,
        // contact details are shared once a booking has been agreed
        email: ["ACCEPTED", "COMPLETED", "NO_SHOW"].includes(c.status) ? c.clientUser.email : null,
      },
      clientRecordId: c.clientRecordId,
      appointmentId: c.appointmentId,
    })),
  };
}

/** Confirm a booking at `time` (null = accepted, time still to be agreed): client record + calendar entry. */
async function confirm(tx, c, time, { assignToUserId, checkPlan } = {}) {
  const profile = c.workspace.professionalProfile;
  const rec = await ensureClientRecord(tx, {
    workspaceId: c.workspaceId,
    clientUser: c.clientUser,
    createdById: profile.userId,
    assignToUserId,
    checkPlan,
  });
  let appointmentId = c.appointmentId;
  if (time) {
    if (time.startsAt <= new Date())
      throw conflict("That time has already passed. Suggest a new time instead.", "time_passed");
    const current = appointmentId && (await tx.appointment.findUnique({ where: { id: appointmentId } }));
    const assigneeId = current?.assigneeId ?? profile.userId;
    await lockCalendar(tx, assigneeId);
    await assertFree(tx, { assigneeId, ...time, exceptId: appointmentId ?? undefined });
    if (current)
      await tx.appointment.update({ where: { id: current.id }, data: { ...time, timeSetAt: new Date() } });
    else
      appointmentId = (
        await tx.appointment.create({
          data: {
            workspaceId: c.workspaceId,
            clientRecordId: rec.id,
            assigneeId,
            createdById: profile.userId,
            title: `Consultation: ${c.clientUser.name}${c.service ? ` (${c.service.name})` : ""}`.slice(
              0,
              200,
            ),
            mode: c.mode,
            ...time,
          },
        })
      ).id;
  }
  return {
    status: "ACCEPTED",
    clientRecordId: rec.id,
    appointmentId,
    respondedAt: c.respondedAt ?? new Date(),
    responseNote: null,
    ...time,
    ...NO_PROPOSAL,
  };
}

const requireStatus = (c, allowed, message) => {
  if (!allowed.includes(c.status)) throw conflict(message);
};

/** Work out the update for one action by one side. Runs inside the transaction with the row locked. */
async function transition(tx, c, side, input, opts) {
  const profile = c.workspace.professionalProfile;
  const isClient = side === "CLIENT";
  const closeAppointment = (status, cancelReason) =>
    c.appointmentId &&
    tx.appointment.update({ where: { id: c.appointmentId }, data: { status, cancelReason } });

  switch (input.action) {
    case "ACCEPT":
      requireStatus(c, ["PENDING"], "This request has already been answered");
      return confirm(tx, c, c.startsAt && { startsAt: c.startsAt, endsAt: c.endsAt }, {
        ...opts,
        checkPlan: !isClient,
      });
    case "DECLINE":
      requireStatus(c, ["PENDING"], "This request has already been answered");
      return {
        status: "DECLINED",
        respondedAt: new Date(),
        responseNote: input.note ?? null,
        ...NO_PROPOSAL,
      };
    case "CANCEL":
      requireStatus(
        c,
        isClient ? ["PENDING", "ACCEPTED"] : ["ACCEPTED"],
        isClient
          ? "Only open requests and upcoming bookings can be cancelled"
          : "Only accepted bookings can be cancelled",
      );
      if (c.status === "ACCEPTED" && c.startsAt && c.startsAt <= new Date())
        throw conflict("This consultation has already started", "time_passed");
      await closeAppointment("CANCELLED", input.note);
      return { status: "CANCELLED", responseNote: input.note ?? null, ...NO_PROPOSAL };
    case "PROPOSE_TIME": {
      requireStatus(c, ["PENDING", "ACCEPTED"], "This booking is closed");
      const { startsAt } = input;
      let endsAt;
      if (isClient) {
        const slot = await findOpenSlot(profile, startsAt, { exceptAppointmentId: c.appointmentId }, tx);
        if (!slot) throw slotGone();
        endsAt = slot.endsAt;
        // Nothing has been agreed yet, so the client is simply changing what they asked for
        if (c.status === "PENDING") return { startsAt, endsAt, responseNote: null, ...NO_PROPOSAL };
      } else {
        const now = Date.now();
        if (+startsAt <= now || +startsAt > now + MAX_DAYS_AHEAD * 86400_000)
          throw new ValidationError([
            { path: "startsAt", message: `Choose a time within the next ${MAX_DAYS_AHEAD} days` },
          ]);
        endsAt = new Date(+startsAt + profile.consultationMinutes * 60_000);
        await assertFree(tx, {
          assigneeId: profile.userId,
          startsAt,
          endsAt,
          exceptId: c.appointmentId ?? undefined,
        });
      }
      return {
        proposedStartsAt: startsAt,
        proposedEndsAt: endsAt,
        proposedBy: side,
        responseNote: input.note ?? null,
      };
    }
    case "ACCEPT_TIME":
    case "DECLINE_TIME":
      requireStatus(c, ["PENDING", "ACCEPTED"], "This booking is closed");
      if (!c.proposedBy || c.proposedBy === side) throw conflict("There is no suggested time to answer");
      if (input.action === "DECLINE_TIME") return { responseNote: input.note ?? null, ...NO_PROPOSAL };
      return confirm(
        tx,
        c,
        { startsAt: c.proposedStartsAt, endsAt: c.proposedEndsAt },
        { ...opts, checkPlan: !isClient },
      );
    case "COMPLETE":
    case "NO_SHOW":
      requireStatus(c, ["ACCEPTED"], "Only accepted bookings can be closed");
      if (c.startsAt ? c.startsAt > new Date() : input.action === "NO_SHOW")
        throw conflict("This consultation has not started yet", "not_started");
      await closeAppointment(input.action === "COMPLETE" ? "COMPLETED" : "NO_SHOW");
      return { status: input.action === "COMPLETE" ? "COMPLETED" : "NO_SHOW", ...NO_PROPOSAL };
  }
}

function describe(side, action, c) {
  const who = side === "CLIENT" ? c.clientUser.name : c.workspace.professionalProfile.user.name;
  switch (action) {
    case "ACCEPT":
      return [
        "Your consultation request was accepted",
        c.startsAt ? `Booked for ${fmtDateTime(c.startsAt)}` : "The time is still to be agreed",
      ];
    case "DECLINE":
      return ["Your consultation request was declined", c.responseNote];
    case "CANCEL":
      return [`${who} cancelled the consultation`, c.responseNote];
    case "PROPOSE_TIME":
      return c.proposedStartsAt
        ? [`${who} suggested a new time`, fmtDateTime(c.proposedStartsAt)]
        : [`${who} changed the requested time`, fmtDateTime(c.startsAt)];
    case "ACCEPT_TIME":
      return [`${who} accepted the new time`, `Booked for ${fmtDateTime(c.startsAt)}`];
    case "DECLINE_TIME":
      return [
        `${who} declined the suggested time`,
        c.status === "ACCEPTED" && c.startsAt
          ? `Still booked for ${fmtDateTime(c.startsAt)}`
          : c.responseNote,
      ];
    case "COMPLETE":
      return ["Your consultation was marked complete"];
    case "NO_SHOW":
      return ["Your consultation was marked as missed"];
  }
}

async function act(actor, side, where, input, opts) {
  const include = {
    clientUser: { select: { id: true, name: true, email: true } },
    service: { select: { name: true } },
    appointment: { select: { assigneeId: true } },
    workspace: {
      select: {
        name: true,
        professionalProfile: {
          select: { id: true, userId: true, consultationMinutes: true, user: { select: { name: true } } },
        },
      },
    },
  };
  const updated = await db().$transaction(async (tx) => {
    // Lock first, then read: the state we check is the state we change
    await tx.$queryRaw`SELECT id FROM consultation_requests WHERE id = ${where.id} FOR UPDATE`;
    const c = await tx.consultationRequest.findFirst({ where, include });
    if (!c) throw new NotFoundError("Request not found");
    const data = await transition(tx, c, side, input, opts);
    return tx.consultationRequest.update({ where: { id: c.id }, data, include });
  });
  const [title, body] = describe(side, input.action, updated);
  const message = { type: `consultation.${input.action.toLowerCase()}`, title, body: body ?? undefined };
  const assigneeId = updated.appointment?.assigneeId;
  if (side === "CLIENT") {
    await notifyPractice(updated.workspaceId, assigneeId, { ...message, link: "/pro/consultations" });
    if (input.action === "ACCEPT_TIME")
      await notify(actor.user.id, {
        type: "consultation.confirmed",
        title: `Your consultation with ${updated.workspace.professionalProfile.user.name} is confirmed`,
        body,
        link: "/client/consultations",
      });
  } else {
    await notify(updated.clientUserId, { ...message, link: "/client/consultations" });
    // Someone else on the team agreed this time: the person who has to be there must know
    if (["ACCEPT", "ACCEPT_TIME"].includes(input.action) && assigneeId && assigneeId !== actor.user.id)
      await notify(assigneeId, {
        type: "consultation.confirmed",
        title: `Consultation booked with ${updated.clientUser.name}`,
        body,
        link: "/pro/consultations",
      });
  }
  if (updated.clientRecordId)
    await db().activityLog.create({
      data: {
        workspaceId: updated.workspaceId,
        actorId: actor.user.id,
        verb: `consultation.${input.action.toLowerCase()}`,
        entityType: "consultation",
        entityId: updated.id,
        clientRecordId: updated.clientRecordId,
        summary: `Consultation: ${input.action.toLowerCase().replaceAll("_", " ")}`,
      },
    });
  await audit({
    action: `consultation.${input.action.toLowerCase()}`,
    actorId: actor.user.id,
    workspaceId: updated.workspaceId,
    resource: `consultation:${updated.id}`,
    ip: actor.ip,
    userAgent: actor.userAgent,
  });
  return updated;
}

export const actAsClient = (actor, id, input) =>
  act(actor, "CLIENT", { id, clientUserId: actor.user.id }, input);

export const actAsProfessional = (ctx, id, input) =>
  act(ctx, "PROFESSIONAL", { id, workspaceId: ctx.workspaceId, ...enquiryScope(ctx) }, input, {
    assignToUserId: ctx.membership.restrictToAssigned ? ctx.user.id : undefined,
  });
