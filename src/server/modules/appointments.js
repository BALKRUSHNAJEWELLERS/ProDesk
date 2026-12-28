import "server-only";
import { z } from "zod";
import { db } from "../db";
import { AppError, ConflictError, NotFoundError, ValidationError } from "../errors";
import { pageArgs, toPage } from "../api";
import { patchOf } from "../schema";
import {
  assertFree,
  lockCalendar,
  logActivity,
  notify,
  notifyPractice,
  requireClient,
  requireMember,
  userNames,
  workScope,
} from "./common";
import { findOpenSlot, slotsForProfile } from "./availability";
import { buildIcs } from "@/lib/ics";
import { fmtDateTime, MODES } from "@/lib/format";
import { MAX_DAYS_AHEAD, MIN_NOTICE_MS } from "@/lib/slots";
import { env } from "../env";

const base = z.object({
  clientRecordId: z.uuid().nullable().optional(),
  assigneeId: z.uuid().optional(),
  title: z.string().trim().min(2).max(200),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  mode: z.enum(["VIDEO", "IN_PERSON", "PHONE"]).default("VIDEO"),
  meetingLink: z
    .url({ protocol: /^https$/ })
    .max(500)
    .nullable()
    .optional(),
  location: z.string().trim().max(300).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});
const order = (v) => v.startsAt == null || v.endsAt == null || v.endsAt > v.startsAt;
export const appointmentCreate = base.refine(order, { path: ["endsAt"], message: "End must be after start" });
export const appointmentPatch = patchOf(base)
  .extend({
    status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"]).optional(),
    cancelReason: z.string().trim().max(500).nullable().optional(),
  })
  .refine(order, { path: ["endsAt"], message: "End must be after start" });
export const appointmentFilter = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  assignee: z.union([z.literal("me"), z.uuid()]).optional(),
  status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"]).optional(),
  clientRecordId: z.uuid().optional(),
});
const note = z.string().trim().max(500).optional();
export const proposalAnswer = z.object({ accept: z.boolean(), note });
export const clientAppointmentAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("CANCEL"), note }),
  z.object({ action: z.literal("PROPOSE_TIME"), startsAt: z.coerce.date(), note }),
  z.object({ action: z.literal("WITHDRAW_PROPOSAL") }),
]);

const MAX_MS = 8 * 3600_000;

export async function listAppointments(ctx, f, page) {
  const rows = await ctx.db.appointment.findMany({
    where: {
      AND: [
        workScope(ctx),
        {
          ...(f.status && { status: f.status }),
          ...(f.clientRecordId && { clientRecordId: f.clientRecordId }),
          ...(f.assignee && { assigneeId: f.assignee === "me" ? ctx.user.id : f.assignee }),
          ...((f.from || f.to) && {
            startsAt: { ...(f.from && { gte: f.from }), ...(f.to && { lte: f.to }) },
          }),
          ...(f.endsAfter && { endsAt: { gte: f.endsAfter } }),
          ...(f.closedBefore && {
            OR: [{ status: { not: "SCHEDULED" } }, { endsAt: { lt: f.closedBefore } }],
          }),
          ...(f.proposed && { proposedStartsAt: { not: null }, status: "SCHEDULED" }),
        },
      ],
    },
    include: {
      clientRecord: { select: { displayName: true } },
      consultation: { select: { id: true, proposedStartsAt: true } },
    },
    orderBy: [{ startsAt: f.newestFirst ? "desc" : "asc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  const names = await userNames(p.items.map((a) => a.assigneeId));
  return { ...p, items: p.items.map((a) => view(a, names)) };
}
const view = ({ clientRecord, consultation, ...a }, names) => ({
  ...a,
  clientName: clientRecord?.displayName ?? null,
  assigneeName: names[a.assigneeId] ?? null,
  consultationId: consultation?.id ?? null,
});
const NO_PROPOSAL = { proposedStartsAt: null, proposedEndsAt: null, proposalNote: null };

/** "3 Jan 2027, 4:30 pm · Video" for messages about an appointment. */
const details = (a) => [fmtDateTime(a.startsAt), MODES[a.mode], a.location].filter(Boolean).join(" · ");
const clientUserOf = async (ctx, a) =>
  a.clientRecordId &&
  (await ctx.db.clientRecord.findFirst({ where: { id: a.clientRecordId }, select: { clientUserId: true } }))
    ?.clientUserId;

export async function createAppointment(ctx, input) {
  if (input.endsAt - input.startsAt > MAX_MS)
    throw new ValidationError([{ path: "endsAt", message: "Appointments are limited to 8 hours" }]);
  const assigneeId = input.assigneeId ?? ctx.user.id;
  await requireMember(ctx, assigneeId);
  if (input.clientRecordId) await requireClient(ctx, input.clientRecordId);
  const a = await ctx.db.$transaction(async (tx) => {
    await lockCalendar(tx, assigneeId);
    await assertFree(tx, { assigneeId, startsAt: input.startsAt, endsAt: input.endsAt });
    return tx.appointment.create({ data: { ...input, assigneeId, createdById: ctx.user.id } });
  });
  // Recording a meeting that already took place is not news
  if (a.startsAt > new Date()) {
    const message = {
      type: "appointment.scheduled",
      title: `Appointment confirmed: ${a.title}`,
      body: details(a),
    };
    const clientUserId = await clientUserOf(ctx, a);
    if (clientUserId) await notify(clientUserId, { ...message, link: "/client/appointments" });
    if (assigneeId !== ctx.user.id)
      await notify(assigneeId, { ...message, link: `/pro/appointments/${a.id}` });
  }
  await logActivity(ctx, {
    verb: "appointment.created",
    entityType: "appointment",
    entityId: a.id,
    clientRecordId: a.clientRecordId,
    summary: `Scheduled ${a.title}`,
  });
  return a;
}

async function requireAppointment(ctx, id, client = ctx.db) {
  const a = await client.appointment.findFirst({
    where: { id, ...workScope(ctx) },
    include: { clientRecord: { select: { displayName: true } }, consultation: true },
  });
  if (!a) throw new NotFoundError("Appointment not found");
  return a;
}
export async function getAppointment(ctx, id) {
  const a = await requireAppointment(ctx, id);
  return view(a, await userNames([a.assigneeId]));
}

/** Lock order everywhere: consultation row, appointment row, then the person's calendar. */
const lockAppointment = (tx, id) => tx.$queryRaw`SELECT id FROM appointments WHERE id = ${id} FOR UPDATE`;

export async function updateAppointment(ctx, id, { cancelReason, ...input }) {
  if (input.assigneeId) await requireMember(ctx, input.assigneeId);
  if (input.clientRecordId) await requireClient(ctx, input.clientRecordId);
  const { before, after, moved, linked } = await ctx.db.$transaction(async (tx) => {
    const [booking] = await tx.$queryRaw`
      SELECT id FROM consultation_requests WHERE "appointmentId" = ${id} FOR UPDATE`;
    await lockAppointment(tx, id);
    const before = await requireAppointment(ctx, id, tx);
    const startsAt = input.startsAt ?? before.startsAt,
      // A new start alone moves the appointment and keeps its length
      endsAt = input.endsAt ?? new Date(+startsAt + (before.endsAt - before.startsAt)),
      assigneeId = input.assigneeId ?? before.assigneeId,
      status = input.status ?? before.status;
    if (endsAt <= startsAt)
      throw new ValidationError([{ path: "endsAt", message: "End must be after start" }]);
    if (endsAt - startsAt > MAX_MS)
      throw new ValidationError([{ path: "endsAt", message: "Appointments are limited to 8 hours" }]);
    const moved = +startsAt !== +before.startsAt || +endsAt !== +before.endsAt;
    if (booking && moved)
      throw new AppError(
        "This appointment is a client's consultation. Suggest a new time from Consultations so the client can agree.",
        { status: 409, code: "needs_client_agreement" },
      );
    await lockCalendar(tx, assigneeId);
    if (status === "SCHEDULED") await assertFree(tx, { assigneeId, startsAt, endsAt, exceptId: id });
    const reason = status === "CANCELLED" ? (cancelReason ?? before.cancelReason) : null;
    // Keep the consultation the client sees in step with its appointment
    if (booking && input.status)
      await tx.consultationRequest.update({
        where: { id: booking.id },
        data: {
          status: status === "SCHEDULED" ? "ACCEPTED" : status,
          ...(status !== "SCHEDULED" && {
            proposedStartsAt: null,
            proposedEndsAt: null,
            proposedBy: null,
          }),
          ...(status === "CANCELLED" && { responseNote: reason }),
        },
      });
    const after = await tx.appointment.update({
      where: { id },
      data: {
        ...input,
        endsAt,
        cancelReason: reason,
        ...(moved && { timeSetAt: new Date() }),
        // Moving it answers the client's request for another time, and a closed appointment has nothing to answer
        ...((moved || status !== "SCHEDULED") && NO_PROPOSAL),
      },
    });
    return { before, after, moved, linked: Boolean(booking) };
  });

  const message = describeChange(before, after, moved, input);
  if (message) {
    const clientUserId = await clientUserOf(ctx, after);
    if (clientUserId)
      await notify(clientUserId, {
        ...message,
        link: linked ? "/client/consultations" : "/client/appointments",
      });
  }
  const link = `/pro/appointments/${id}`;
  if (after.assigneeId !== before.assigneeId) {
    if (after.assigneeId !== ctx.user.id && after.status === "SCHEDULED")
      await notify(after.assigneeId, {
        type: "appointment.scheduled",
        title: `Appointment assigned to you: ${after.title}`,
        body: details(after),
        link,
      });
    if (before.assigneeId !== ctx.user.id)
      await notify(before.assigneeId, {
        type: "appointment.reassigned",
        title: `Appointment given to a colleague: ${after.title}`,
        body: details(after),
        link: "/pro/appointments",
      });
  } else if (message && after.assigneeId !== ctx.user.id)
    await notify(after.assigneeId, { ...message, link });
  await logActivity(ctx, {
    verb: `appointment.${(input.status ?? (moved ? "moved" : "updated")).toLowerCase()}`,
    entityType: "appointment",
    entityId: id,
    clientRecordId: after.clientRecordId,
    summary: `${after.status === "CANCELLED" && before.status !== "CANCELLED" ? "Cancelled" : moved ? "Moved" : "Updated"} appointment ${after.title}`,
  });
  return after;
}

/** What the other people should be told about a change, or null when it does not concern them. */
function describeChange(before, after, moved, input) {
  if (after.status === "CANCELLED")
    return before.status === "CANCELLED"
      ? null
      : {
          type: "appointment.cancelled",
          title: `Appointment cancelled: ${after.title}`,
          body: [fmtDateTime(before.startsAt), after.cancelReason].filter(Boolean).join("\n"),
        };
  if (after.status !== "SCHEDULED" || after.startsAt <= new Date()) return null;
  if (before.status !== "SCHEDULED")
    return {
      type: "appointment.scheduled",
      title: `Appointment confirmed: ${after.title}`,
      body: details(after),
    };
  if (moved)
    return {
      type: "appointment.moved",
      title: `Appointment moved: ${after.title}`,
      body: `New time: ${details(after)}\nBefore: ${fmtDateTime(before.startsAt)}`,
    };
  if (["meetingLink", "location", "mode"].some((k) => input[k] !== undefined && input[k] !== before[k]))
    return {
      type: "appointment.details",
      title: `Meeting details changed: ${after.title}`,
      body: details(after),
    };
  return null;
}

/** Answer the client's request for another time. */
export async function answerProposal(ctx, id, { accept, note: reply }) {
  const { before, after } = await ctx.db.$transaction(async (tx) => {
    await lockAppointment(tx, id);
    const before = await requireAppointment(ctx, id, tx);
    if (before.status !== "SCHEDULED" || !before.proposedStartsAt)
      throw new ConflictError("There is no suggested time to answer");
    if (!accept) return { before, after: await tx.appointment.update({ where: { id }, data: NO_PROPOSAL }) };
    const time = { startsAt: before.proposedStartsAt, endsAt: before.proposedEndsAt };
    if (time.startsAt <= new Date())
      throw new ConflictError("That time has already passed. Choose a new time instead.", "time_passed");
    await lockCalendar(tx, before.assigneeId);
    await assertFree(tx, { assigneeId: before.assigneeId, ...time, exceptId: id });
    return {
      before,
      after: await tx.appointment.update({
        where: { id },
        data: { ...time, timeSetAt: new Date(), ...NO_PROPOSAL },
      }),
    };
  });
  const clientUserId = await clientUserOf(ctx, after);
  const message = accept
    ? { type: "appointment.moved", title: `New time confirmed: ${after.title}`, body: details(after) }
    : {
        type: "appointment.time_declined",
        title: `The time you suggested does not work: ${after.title}`,
        body: [`Still booked for ${details(after)}`, reply].filter(Boolean).join("\n"),
      };
  if (clientUserId) await notify(clientUserId, { ...message, link: "/client/appointments" });
  if (accept && after.assigneeId !== ctx.user.id)
    await notify(after.assigneeId, {
      type: "appointment.moved",
      title: `Appointment moved: ${after.title}`,
      body: `New time: ${details(after)}\nBefore: ${fmtDateTime(before.startsAt)}`,
      link: `/pro/appointments/${id}`,
    });
  await logActivity(ctx, {
    verb: accept ? "appointment.moved" : "appointment.time_declined",
    entityType: "appointment",
    entityId: id,
    clientRecordId: after.clientRecordId,
    summary: `${accept ? "Accepted" : "Declined"} the client's new time for ${after.title}`,
  });
  return after;
}

// ---- Client side ----
const OWN = {
  id: true,
  title: true,
  startsAt: true,
  endsAt: true,
  mode: true,
  meetingLink: true,
  location: true,
  status: true,
  cancelReason: true,
  proposedStartsAt: true,
  proposalNote: true,
  workspace: { select: { name: true } },
  consultation: { select: { id: true } },
};
const ownWhere = (actor) => ({ clientRecord: { clientUserId: actor.user.id } });

/** Upcoming appointments, or with `past` everything that is over or cancelled, newest first. */
export async function listOwnAppointments(actor, page, { past = false } = {}) {
  const now = new Date();
  const rows = await db().appointment.findMany({
    where: {
      ...ownWhere(actor),
      ...(past
        ? { OR: [{ status: { not: "SCHEDULED" } }, { endsAt: { lt: now } }] }
        : { status: "SCHEDULED", endsAt: { gte: now } }),
    },
    select: OWN,
    orderBy: [{ startsAt: past ? "desc" : "asc" }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return {
    ...p,
    items: p.items.map(({ consultation, ...a }) => ({ ...a, consultationId: consultation?.id ?? null })),
  };
}

async function requireOwn(actor, id, client = db()) {
  const a = await client.appointment.findFirst({
    where: { id, ...ownWhere(actor) },
    include: { consultation: { select: { id: true } }, clientRecord: { select: { displayName: true } } },
  });
  if (!a) throw new NotFoundError("Appointment not found");
  return a;
}
function requireChangeable(a) {
  if (a.consultation)
    throw new ConflictError("This is a consultation. Change it from Consultations.", "use_consultation");
  if (a.status !== "SCHEDULED") throw new ConflictError("This appointment is closed");
  if (a.startsAt <= new Date())
    throw new ConflictError("This appointment has already started", "time_passed");
}

/**
 * The calendar the client may choose from: the person they meet, with slots as long as this appointment.
 * Null when that person publishes no hours; the client can then suggest any time.
 */
async function bookable(a, client = db()) {
  const p = await client.professionalProfile.findUnique({
    where: { userId: a.assigneeId },
    select: { id: true, userId: true, _count: { select: { availability: true } } },
  });
  if (!p?._count.availability) return null;
  return { id: p.id, userId: p.userId, consultationMinutes: Math.round((a.endsAt - a.startsAt) / 60_000) };
}

export async function ownAppointmentSlots(actor, id, { days }) {
  const a = await requireOwn(actor, id);
  requireChangeable(a);
  const profile = await bookable(a);
  if (!profile) return { published: false, items: [] };
  const now = Date.now();
  const items = await slotsForProfile(profile, {
    from: now + MIN_NOTICE_MS,
    to: now + days * 86400_000,
    exceptAppointmentId: id,
  });
  return { published: true, items: items.filter((s) => +s.startsAt !== +a.startsAt) };
}

export async function actOnOwnAppointment(actor, id, input) {
  const { before, after } = await db().$transaction(async (tx) => {
    await lockAppointment(tx, id);
    const before = await requireOwn(actor, id, tx);
    requireChangeable(before);
    const save = (data) => tx.appointment.update({ where: { id }, data });
    if (input.action === "CANCEL")
      return {
        before,
        after: await save({ status: "CANCELLED", cancelReason: input.note || null, ...NO_PROPOSAL }),
      };
    if (input.action === "WITHDRAW_PROPOSAL") {
      if (!before.proposedStartsAt) throw new ConflictError("There is no suggested time to withdraw");
      return { before, after: await save(NO_PROPOSAL) };
    }
    const { startsAt } = input;
    const bad = (message) => new ValidationError([{ path: "startsAt", message }]);
    if (+startsAt === +before.startsAt) throw bad("This is the current time");
    const profile = await bookable(before, tx);
    if (profile) {
      if (!(await findOpenSlot(profile, startsAt, { exceptAppointmentId: id }, tx)))
        throw new AppError("That time is no longer available. Choose another slot.", {
          status: 409,
          code: "slot_taken",
          details: [{ path: "startsAt", message: "That time is no longer available. Choose another slot." }],
        });
    } else if (+startsAt < Date.now() + MIN_NOTICE_MS || +startsAt > Date.now() + MAX_DAYS_AHEAD * 86400_000)
      throw bad(`Choose a time at least 2 hours from now and within ${MAX_DAYS_AHEAD} days`);
    return {
      before,
      after: await save({
        proposedStartsAt: startsAt,
        proposedEndsAt: new Date(+startsAt + (before.endsAt - before.startsAt)),
        proposalNote: input.note || null,
      }),
    };
  });
  const who = before.clientRecord.displayName;
  const [title, body] = {
    CANCEL: [
      `${who} cancelled an appointment`,
      [`${after.title}, ${fmtDateTime(after.startsAt)}`, input.note].filter(Boolean).join("\n"),
    ],
    PROPOSE_TIME: [
      `${who} asks for another time`,
      `${after.title}: ${fmtDateTime(before.startsAt)} to ${fmtDateTime(after.proposedStartsAt)}`,
    ],
    WITHDRAW_PROPOSAL: [`${who} keeps the original time`, `${after.title}, ${fmtDateTime(after.startsAt)}`],
  }[input.action];
  const verb = { CANCEL: "cancelled", PROPOSE_TIME: "time_suggested", WITHDRAW_PROPOSAL: "time_kept" }[
    input.action
  ];
  await notifyPractice(after.workspaceId, after.assigneeId, {
    type: `appointment.${verb}`,
    title,
    body,
    link: `/pro/appointments/${id}`,
  });
  await db().activityLog.create({
    data: {
      workspaceId: after.workspaceId,
      actorId: actor.user.id,
      verb: `appointment.${verb}`,
      entityType: "appointment",
      entityId: id,
      clientRecordId: after.clientRecordId,
      summary: title,
    },
  });
  return { id, status: after.status, startsAt: after.startsAt, proposedStartsAt: after.proposedStartsAt };
}

// ---- Calendar file ----
const icsOf = (a, title, path) =>
  buildIcs({
    uid: `appointment-${a.id}@${new URL(env().APP_URL).hostname}`,
    title,
    startsAt: a.startsAt,
    endsAt: a.endsAt,
    location: a.location ?? a.meetingLink,
    description: a.meetingLink ? `Join: ${a.meetingLink}` : undefined,
    url: new URL(path, env().APP_URL).href,
    updatedAt: a.timeSetAt,
    cancelled: a.status === "CANCELLED",
  });
export async function appointmentIcs(ctx, id) {
  const a = await requireAppointment(ctx, id);
  return icsOf(a, a.title, `/pro/appointments/${id}`);
}
export async function ownAppointmentIcs(actor, id) {
  const a = await db().appointment.findFirst({
    where: { id, ...ownWhere(actor) },
    include: { workspace: { select: { name: true } } },
  });
  if (!a) throw new NotFoundError("Appointment not found");
  return icsOf(a, `Appointment with ${a.workspace.name}`, "/client/appointments");
}
