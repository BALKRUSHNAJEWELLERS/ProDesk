import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { ConflictError, NotFoundError } from "../errors";
import { MAX_DAYS_AHEAD, MIN_NOTICE_MS, openSlots } from "@/lib/slots";
import { addDays, dayStart } from "@/lib/calendar";
import { LISTED } from "./professionals";

const rule = z
  .object({
    weekday: z.number().int().min(0).max(6),
    startMin: z.number().int().min(0).max(1439),
    endMin: z.number().int().min(1).max(1440),
  })
  .refine((r) => r.endMin > r.startMin, { path: ["endMin"], message: "End must be after start" });

export const availabilitySchema = z
  .object({
    consultationMinutes: z.number().int().min(15).max(180).multipleOf(5),
    rules: z.array(rule).max(28),
  })
  .superRefine((v, c) => {
    const sorted = [...v.rules].sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin);
    if (sorted.some((r, i) => i && sorted[i - 1].weekday === r.weekday && sorted[i - 1].endMin > r.startMin))
      c.addIssue({ code: "custom", path: ["rules"], message: "Hours on the same day must not overlap" });
    if (v.rules.some((r) => r.endMin - r.startMin < v.consultationMinutes))
      c.addIssue({
        code: "custom",
        path: ["rules"],
        message: "Each period must be at least as long as one consultation",
      });
  });

export const slotsQuery = z.object({ days: z.coerce.number().int().min(1).max(MAX_DAYS_AHEAD).default(14) });

const day = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 14:30");
/** Time off as people enter it: whole days in India unless a start or end time is given. */
export const timeOffSchema = z
  .object({
    from: day,
    to: day.optional(),
    startTime: time.optional(),
    endTime: time.optional(),
    note: z.string().trim().max(200).optional(),
  })
  .transform((v) => ({
    startsAt: new Date(`${v.from}T${v.startTime ?? "00:00"}:00+05:30`),
    endsAt: v.endTime
      ? new Date(`${v.to ?? v.from}T${v.endTime}:00+05:30`)
      : dayStart(addDays(v.to ?? v.from, 1)),
    note: v.note || null,
  }))
  .superRefine((v, c) => {
    const issue = (path, message) => c.addIssue({ code: "custom", path: [path], message });
    if (v.endsAt <= v.startsAt) issue("to", "The end must be after the start");
    else if (v.endsAt <= new Date()) issue("to", "This period has already passed");
    else if (v.endsAt - v.startsAt > 366 * 86400_000)
      issue("to", "Time off is limited to one year at a time");
  });
const MAX_TIME_OFF = 100;

const RULE = { weekday: true, startMin: true, endMin: true };

export async function getAvailability(userId) {
  const p = await db().professionalProfile.findUnique({
    where: { userId },
    select: {
      consultationMinutes: true,
      availability: { select: RULE, orderBy: [{ weekday: "asc" }, { startMin: "asc" }] },
    },
  });
  if (!p) throw new NotFoundError("No professional profile");
  return { consultationMinutes: p.consultationMinutes, rules: p.availability };
}

/** Replace the weekly hours. Existing bookings are untouched. */
export async function setAvailability(actor, input) {
  const p = await db().professionalProfile.findUnique({ where: { userId: actor.user.id } });
  if (!p) throw new NotFoundError("No professional profile");
  await db().$transaction([
    db().availabilityRule.deleteMany({ where: { profileId: p.id } }),
    db().availabilityRule.createMany({ data: input.rules.map((r) => ({ ...r, profileId: p.id })) }),
    db().professionalProfile.update({
      where: { id: p.id },
      data: { consultationMinutes: input.consultationMinutes },
    }),
  ]);
  await audit({
    action: "availability.update",
    actorId: actor.user.id,
    workspaceId: p.workspaceId,
    resource: `profile:${p.id}`,
    ip: actor.ip,
    userAgent: actor.userAgent,
  });
  return getAvailability(actor.user.id);
}

// ---- Time off ----
async function ownProfile(userId) {
  const p = await db().professionalProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!p) throw new NotFoundError("No professional profile");
  return p;
}
const OFF = { id: true, startsAt: true, endsAt: true, note: true };

/** Current and future time off, soonest first. */
export async function listTimeOff(userId, { from = new Date(), to } = {}) {
  const p = await ownProfile(userId);
  return db().timeOff.findMany({
    where: { profileId: p.id, endsAt: { gt: from }, ...(to && { startsAt: { lt: to } }) },
    select: OFF,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
}
/** Appointments already agreed are kept; the caller is told how many fall inside. */
export async function addTimeOff(actor, input) {
  const p = await ownProfile(actor.user.id);
  if ((await db().timeOff.count({ where: { profileId: p.id, endsAt: { gt: new Date() } } })) >= MAX_TIME_OFF)
    throw new ConflictError(`You can plan up to ${MAX_TIME_OFF} periods. Remove some first.`, "too_many");
  const [timeOff, appointments] = await Promise.all([
    db().timeOff.create({ data: { ...input, profileId: p.id }, select: OFF }),
    db().appointment.count({
      where: {
        assigneeId: actor.user.id,
        status: "SCHEDULED",
        startsAt: { lt: input.endsAt },
        endsAt: { gt: input.startsAt },
      },
    }),
  ]);
  return { timeOff, appointments };
}
export async function removeTimeOff(actor, id) {
  const { count } = await db().timeOff.deleteMany({ where: { id, profile: { userId: actor.user.id } } });
  if (!count) throw new NotFoundError("Time off not found");
}

/** Open slots for a professional's profile row: weekly hours minus time off and everything in their calendar. */
export async function slotsForProfile(profile, { from, to, exceptAppointmentId }, client = db()) {
  // a slot may start just before `to` and still run into something later
  const overlaps = {
    startsAt: { lt: new Date(+to + profile.consultationMinutes * 60_000) },
    endsAt: { gt: new Date(+from) },
  };
  const span = { startsAt: true, endsAt: true };
  const [rules, busy, off] = await Promise.all([
    client.availabilityRule.findMany({ where: { profileId: profile.id }, select: RULE }),
    client.appointment.findMany({
      where: {
        assigneeId: profile.userId,
        status: "SCHEDULED",
        ...overlaps,
        ...(exceptAppointmentId && { id: { not: exceptAppointmentId } }),
      },
      select: span,
    }),
    client.timeOff.findMany({ where: { profileId: profile.id, ...overlaps }, select: span }),
  ]);
  return openSlots({ rules, minutes: profile.consultationMinutes, busy: [...busy, ...off], from, to });
}

/** The open slot starting exactly at `startsAt`, or undefined. Enforces notice and booking horizon. */
export async function findOpenSlot(profile, startsAt, opts = {}, client = db()) {
  const now = Date.now();
  if (+startsAt < now + MIN_NOTICE_MS || +startsAt > now + MAX_DAYS_AHEAD * 86400_000) return undefined;
  const slots = await slotsForProfile(profile, { from: +startsAt, to: +startsAt + 1, ...opts }, client);
  return slots.find((s) => +s.startsAt === +startsAt);
}

/** Public: open slots only. Never says why a time is missing, or that the person is busy. */
export async function publicSlots(slug, { days }) {
  const p = await db().professionalProfile.findFirst({
    where: { slug, ...LISTED },
    select: { id: true, userId: true, consultationMinutes: true, acceptingClients: true },
  });
  if (!p) throw new NotFoundError("Professional not found");
  const from = Date.now() + MIN_NOTICE_MS;
  return {
    consultationMinutes: p.consultationMinutes,
    items: p.acceptingClients ? await slotsForProfile(p, { from, to: Date.now() + days * 86400_000 }) : [],
  };
}
