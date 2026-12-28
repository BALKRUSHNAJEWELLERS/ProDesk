import "server-only";
import { z } from "zod";
import { db } from "../db";
import { addDays, addMonths, dayStart, monthStart, weekStart } from "@/lib/calendar";
import { istDate } from "@/lib/dates";

export const PERIODS = [
  [7, "Last 7 days"],
  [30, "Last 30 days"],
  [90, "Last 90 days"],
  [365, "Last 12 months"],
];
export const reportQuery = z.object({
  days: z.coerce
    .number()
    .refine((d) => PERIODS.some(([p]) => p === d), "Use 7, 30, 90 or 365")
    .default(30),
});

// Bars per day up to a month, then per week, then per month: about 7 to 31 bars, whatever the period
const UNIT = { 7: "day", 30: "day", 90: "week", 365: "month" };
const bucketOf = { day: (d) => d, week: weekStart, month: monthStart };
const next = { day: (d) => addDays(d, 1), week: (d) => addDays(d, 7), month: (d) => addMonths(d, 1) };

/** Consultation requests per day, week or month (India time), including the empty ones. */
async function consultationSeries(from, today, unit) {
  const rows = await db().$queryRaw`
    SELECT to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, count(*)::int AS n
    FROM consultation_requests WHERE "createdAt" >= ${dayStart(from)} GROUP BY 1`;
  const bars = new Map();
  for (let d = bucketOf[unit](from); d <= today; d = next[unit](d)) bars.set(d, 0);
  for (const { day, n } of rows) {
    const key = bucketOf[unit](day);
    if (bars.has(key)) bars.set(key, bars.get(key) + n);
  }
  return [...bars].map(([start, value]) => ({ start, value }));
}

const by = async (q, key) => Object.fromEntries((await q).map((r) => [r[key], r._count._all]));

/** Activity in a period. Counts only: no names, messages, notes or documents. */
export async function activityReport({ days }, now = new Date()) {
  const today = istDate(now);
  const from = addDays(today, 1 - days);
  const since = dayStart(from);
  const unit = UNIT[days];
  const created = { createdAt: { gte: since } };
  const count = { _count: { _all: true } };
  const [
    clients,
    professionals,
    consultations,
    appointments,
    serviceRequests,
    itr,
    submitted,
    decided,
    [review],
    series,
  ] = await Promise.all([
    db().user.count({ where: { ...created, role: "CLIENT" } }),
    db().professionalProfile.count({ where: created }),
    by(db().consultationRequest.groupBy({ by: ["status"], where: created, ...count }), "status"),
    by(
      db().appointment.groupBy({
        by: ["status"],
        where: { startsAt: { gte: since, lte: now } },
        ...count,
      }),
      "status",
    ),
    by(db().serviceRequest.groupBy({ by: ["status"], where: created, ...count }), "status"),
    db().itrEnquiry.count({ where: created }),
    db().verificationSubmission.count({ where: { submittedAt: { gte: since } } }),
    by(
      db().verificationSubmission.groupBy({ by: ["status"], where: { decidedAt: { gte: since } }, ...count }),
      "status",
    ),
    db().$queryRaw`
      SELECT (percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM "decidedAt" - "submittedAt")) / 3600)::float AS hours
      FROM verification_submissions WHERE "decidedAt" >= ${since}`,
    consultationSeries(from, today, unit),
  ]);
  return {
    from,
    to: today,
    unit,
    signups: { clients, professionals },
    consultations: { total: series.reduce((n, b) => n + b.value, 0), byStatus: consultations, series },
    appointments,
    serviceRequests,
    itrEnquiries: itr,
    verification: { submitted, decided, medianHours: review.hours },
  };
}

/** How things stand now, whatever the period. */
export async function standingReport() {
  const count = { _count: { _all: true } };
  const [accounts, roles, plans] = await Promise.all([
    by(db().user.groupBy({ by: ["status"], ...count }), "status"),
    by(db().user.groupBy({ by: ["role"], ...count }), "role"),
    by(
      db().subscription.groupBy({ by: ["planId"], where: { status: { not: "EXPIRED" } }, ...count }),
      "planId",
    ),
  ]);
  return { accounts, roles, plans };
}
