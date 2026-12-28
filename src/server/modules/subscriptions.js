import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { requireGateway } from "../billing";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { pageArgs, toPage } from "../api";
import { notify, notifyMany } from "./notifications";
import { currentPlan } from "./plan-limits";
import { addMonths, changeKind, endsAt, FREE_PLAN, isCurrent, nextRenewal } from "@/lib/billing";
import { endOfDay, istDate } from "@/lib/dates";
import { fmtDate } from "@/lib/format";

const limit = (max) => z.number().int().min(1).max(max).nullable().optional();
export const planPatch = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  description: z.string().trim().min(2).max(300).optional(),
  // Whole rupees on the form, paise in the database
  monthlyPrice: limit(1_000_000),
  annualPrice: limit(10_000_000),
  maxMembers: limit(10_000),
  maxStorageMb: limit(100_000_000),
  maxClients: limit(1_000_000),
  isActive: z.boolean().optional(),
});
export const planAssign = z.object({
  planId: z.string().trim().min(1).max(40),
  endsOn: z.iso.date().nullable().optional(), // the last day; empty = until it is changed
  note: z.string().trim().max(300).nullable().optional(),
});
export const checkoutSchema = z.object({
  planId: z.string().trim().min(1).max(40),
  interval: z.enum(["MONTHLY", "ANNUAL"]),
});
export const subscriptionAction = z.object({ action: z.enum(["CANCEL", "RESUME"]) });

export const listPlans = ({ activeOnly = false } = {}) =>
  db().plan.findMany({ where: activeOnly ? { isActive: true } : {}, orderBy: { rank: "asc" } });

/** Only a plan with a price for that interval can be bought. */
export const priceOf = (plan, interval) => (interval === "ANNUAL" ? plan.annualPaise : plan.monthlyPaise);

const adminAudit = (admin, action, resource, extra) =>
  audit({ action, actorId: admin.user.id, resource, ip: admin.ip, userAgent: admin.userAgent, ...extra });

export async function updatePlan(admin, id, { monthlyPrice, annualPrice, ...input }) {
  const before = await db().plan.findUnique({ where: { id } });
  if (!before) throw new NotFoundError("Plan not found");
  if (id === FREE_PLAN && (input.isActive === false || monthlyPrice || annualPrice))
    throw new ValidationError([
      {
        path: monthlyPrice ? "monthlyPrice" : annualPrice ? "annualPrice" : "isActive",
        message: "The free plan stays free and available",
      },
    ]);
  const paise = (v) => (v == null ? v : v * 100);
  const plan = await db().plan.update({
    where: { id },
    data: { ...input, monthlyPaise: paise(monthlyPrice), annualPaise: paise(annualPrice) },
  });
  await adminAudit(admin, "admin.plan_update", `plan:${id}`, { meta: { before, after: plan } });
  return plan;
}

// ----- Given by an administrator (nothing is charged) -----

export async function assignPlan(admin, workspaceId, { planId, endsOn, note }) {
  const now = new Date();
  const until = endsOn ? endOfDay(endsOn) : null;
  if (until && until <= now)
    throw new ValidationError([{ path: "endsOn", message: "Choose today or a later date" }]);
  const out = await db().$transaction(async (tx) => {
    // Lock the practice: two administrators, or a payment arriving now, must not overwrite each other
    const [ws] = await tx.$queryRaw`SELECT id FROM workspaces WHERE id = ${workspaceId} FOR UPDATE`;
    if (!ws) throw new NotFoundError("Practice not found");
    const plan = await tx.plan.findUnique({ where: { id: planId } });
    if (!plan) throw new ValidationError([{ path: "planId", message: "Unknown plan" }]);
    const { plan: before, subscription } = await currentPlan(workspaceId, tx);
    if (subscription?.source === "GATEWAY" && isCurrent(subscription, now))
      throw new ConflictError("This practice pays for its plan. It has to be cancelled there first.");
    if (planId === FREE_PLAN) {
      if (!subscription) return { plan, changed: false };
      await tx.subscription.delete({ where: { workspaceId } });
    } else {
      const data = {
        planId,
        status: "ACTIVE",
        source: "MANUAL",
        interval: null,
        anchorAt: now,
        currentPeriodStart: now,
        currentPeriodEnd: until,
        cancelAtPeriodEnd: false,
        scheduledPlanId: null,
        scheduledInterval: null,
        gateway: null,
        gatewaySubscriptionId: null,
      };
      await tx.subscription.upsert({
        where: { workspaceId },
        create: { workspaceId, ...data },
        update: data,
      });
    }
    await tx.subscriptionEvent.create({
      data: {
        workspaceId,
        type: planId === FREE_PLAN ? "removed" : "assigned",
        planId,
        previousPlanId: before.id,
        actorId: admin.user.id,
        note,
      },
    });
    return { plan, changed: true };
  });
  if (out.changed) {
    await adminAudit(admin, "admin.plan_assign", `plan:${planId}`, {
      workspaceId,
      meta: { until: endsOn ?? null },
    });
    await notifyOwners(workspaceId, {
      type: "billing.plan_changed",
      title: `Your practice is now on the ${out.plan.name} plan`,
      body: until && planId !== FREE_PLAN ? `Until ${fmtDate(until)}. Nothing is charged.` : undefined,
      link: "/pro/billing",
    });
  }
  return { planId: out.plan.id, until };
}

/** Plans and payments concern the owners only. */
async function notifyOwners(workspaceId, message) {
  const rows = await db().membership.findMany({
    where: { workspaceId, role: "OWNER" },
    select: { userId: true },
  });
  if (message.dedupeKey)
    for (const { userId } of rows)
      await notify(userId, { ...message, dedupeKey: `${message.dedupeKey}:${userId}` });
  else
    await notifyMany(
      rows.map((r) => r.userId),
      message,
    );
}

/** Practices on anything but the free plan, soonest end first. */
export async function listSubscriptions(page) {
  const rows = await db().subscription.findMany({
    include: {
      plan: { select: { name: true } },
      workspace: { select: { name: true, professionalProfile: { select: { id: true } } } },
    },
    orderBy: [{ currentPeriodEnd: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    ...pageArgs(page),
  });
  const p = toPage(rows, page.limit);
  return { ...p, items: p.items.map((s) => ({ ...s, isCurrent: isCurrent(s) })) };
}
export const listEvents = (workspaceId, take = 20) =>
  db().subscriptionEvent.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, take });

// ----- Bought by the practice. All of this needs a payment provider, and there is none yet. -----

/** Start buying a plan. Refuses until a payment provider is configured. */
export async function startCheckout(ctx, { planId, interval }) {
  const g = requireGateway();
  const plan = await db().plan.findFirst({ where: { id: planId, isActive: true } });
  if (!plan || !priceOf(plan, interval))
    throw new ValidationError([{ path: "planId", message: "This plan is not on sale" }]);
  const { plan: current, subscription } = await currentPlan(ctx.workspaceId);
  const paying = subscription?.source === "GATEWAY" && isCurrent(subscription);
  const kind = changeKind(
    { rank: current.rank, interval: paying ? subscription.interval : null },
    { rank: plan.rank, interval },
  );
  if (paying && !kind) throw new ConflictError("Your practice already has this plan");
  if (paying && kind !== "upgrade") {
    // Smaller plan or other interval: what has been paid for lasts until the renewal date
    await g.changeAtRenewal(subscription.gatewaySubscriptionId, { plan, interval });
    await db().$transaction([
      db().subscription.update({
        where: { workspaceId: ctx.workspaceId },
        data: { scheduledPlanId: planId, scheduledInterval: interval, cancelAtPeriodEnd: false },
      }),
      db().subscriptionEvent.create({
        data: {
          workspaceId: ctx.workspaceId,
          type: "change_scheduled",
          planId,
          previousPlanId: current.id,
          actorId: ctx.user.id,
        },
      }),
    ]);
    return { scheduledFor: subscription.currentPeriodEnd };
  }
  // The plan starts when the provider confirms the payment (recordPayment), never when this returns
  return g.createCheckout({
    workspaceId: ctx.workspaceId,
    plan,
    interval,
    email: ctx.user.email,
    returnUrl: "/pro/billing",
  });
}

/** Stop renewing at the end of the paid period, or take that back. */
export async function setCancelled(ctx, action) {
  const g = requireGateway();
  const sub = await db().subscription.findUnique({ where: { workspaceId: ctx.workspaceId } });
  if (sub?.source !== "GATEWAY" || !isCurrent(sub))
    throw new ConflictError("There is no paid plan to change");
  const cancel = action === "CANCEL";
  if (sub.cancelAtPeriodEnd === cancel) return;
  await (cancel ? g.cancelAtPeriodEnd : g.resume)(sub.gatewaySubscriptionId);
  await db().$transaction([
    db().subscription.update({
      where: { id: sub.id },
      data: { cancelAtPeriodEnd: cancel, ...(cancel && { scheduledPlanId: null, scheduledInterval: null }) },
    }),
    db().subscriptionEvent.create({
      data: {
        workspaceId: ctx.workspaceId,
        type: cancel ? "cancel_scheduled" : "resumed",
        planId: sub.planId,
        actorId: ctx.user.id,
      },
    }),
  ]);
}

/**
 * A payment went through: first purchase, renewal or upgrade. Only for events whose signature the provider's
 * adapter has checked. Safe to call again with the same event: providers repeat their messages.
 */
export async function recordPayment({
  gateway,
  eventId,
  gatewaySubscriptionId,
  workspaceId,
  planId,
  interval,
  amountPaise,
  paidAt,
}) {
  return db().$transaction(async (tx) => {
    const [ws] = await tx.$queryRaw`SELECT id FROM workspaces WHERE id = ${workspaceId} FOR UPDATE`;
    if (!ws) throw new NotFoundError("Practice not found");
    if (await tx.subscriptionEvent.findUnique({ where: { gatewayEventId: eventId } })) return null;
    const sub = await tx.subscription.findUnique({ where: { workspaceId } });
    // Same plan, same subscription at the provider: the next period follows the one before it, without a gap or
    // an overlap. Anything else starts a new period on the day of payment.
    const renewal =
      sub?.gatewaySubscriptionId === gatewaySubscriptionId &&
      sub.planId === planId &&
      sub.interval === interval &&
      isCurrent(sub, paidAt);
    const change = renewal
      ? {
          anchorAt: sub.anchorAt,
          currentPeriodStart: sub.currentPeriodEnd,
          currentPeriodEnd: nextRenewal(sub.anchorAt, sub.currentPeriodEnd, interval),
        }
      : {
          anchorAt: paidAt,
          currentPeriodStart: paidAt,
          currentPeriodEnd: addMonths(paidAt, interval === "ANNUAL" ? 12 : 1),
        };
    const data = {
      ...change,
      planId,
      interval,
      status: "ACTIVE",
      source: "GATEWAY",
      gateway,
      gatewaySubscriptionId,
      ...(!renewal && { cancelAtPeriodEnd: false, scheduledPlanId: null, scheduledInterval: null }),
    };
    const updated = await tx.subscription.upsert({
      where: { workspaceId },
      create: { workspaceId, ...data },
      update: data,
    });
    await tx.subscriptionEvent.create({
      data: {
        workspaceId,
        type: renewal ? "renewed" : isCurrent(sub, paidAt) ? "changed" : "started",
        planId,
        previousPlanId: sub?.planId ?? FREE_PLAN,
        gatewayEventId: eventId,
        amountPaise,
      },
    });
    return updated;
  });
}

/** A renewal failed. The plan stays for a few days (GRACE_DAYS) while the owner sorts it out. */
export async function recordPaymentFailure({ eventId, gatewaySubscriptionId }) {
  const sub = await db().$transaction(async (tx) => {
    const found = await tx.subscription.findUnique({ where: { gatewaySubscriptionId } });
    if (!found || found.status === "EXPIRED") return null;
    if (await tx.subscriptionEvent.findUnique({ where: { gatewayEventId: eventId } })) return null;
    await tx.subscriptionEvent.create({
      data: {
        workspaceId: found.workspaceId,
        type: "payment_failed",
        planId: found.planId,
        gatewayEventId: eventId,
      },
    });
    return tx.subscription.update({ where: { id: found.id }, data: { status: "PAST_DUE" } });
  });
  if (sub)
    await notifyOwners(sub.workspaceId, {
      type: "billing.payment_failed",
      title: "The payment for your plan did not go through",
      body: `Update your payment before ${fmtDate(endsAt(sub))} to keep your plan.`,
      link: "/pro/billing",
    });
}

// ----- Background work -----

const DAY = 86400_000;
/** Close plans that have ended and warn a week ahead. Access itself never depends on this (see isCurrent). */
export async function sweepSubscriptions(now = new Date()) {
  const due = await db().subscription.findMany({
    where: { status: { not: "EXPIRED" }, currentPeriodEnd: { lte: new Date(+now + 7 * DAY) } },
    include: { plan: { select: { name: true } } },
    orderBy: { currentPeriodEnd: "asc" },
    take: 500,
  });
  let closed = 0;
  for (const sub of due) {
    if (isCurrent(sub, now)) {
      // Something that renews by itself needs no warning
      if (sub.currentPeriodEnd > now && (sub.source === "MANUAL" || sub.cancelAtPeriodEnd))
        await notifyOwners(sub.workspaceId, {
          type: "billing.ending",
          title: `Your ${sub.plan.name} plan ends on ${fmtDate(sub.currentPeriodEnd)}`,
          body: "After that your practice is on the Free plan. Everything you have stays.",
          link: "/pro/billing",
          dedupeKey: `plan-ending:${sub.id}:${istDate(sub.currentPeriodEnd)}`,
        });
      continue;
    }
    // Only if nothing changed meanwhile, e.g. a payment that arrived just now
    const done = await db().$transaction(async (tx) => {
      const { count } = await tx.subscription.updateMany({
        where: { id: sub.id, status: sub.status, currentPeriodEnd: sub.currentPeriodEnd },
        data: { status: "EXPIRED" },
      });
      if (count)
        await tx.subscriptionEvent.create({
          data: {
            workspaceId: sub.workspaceId,
            type: "expired",
            planId: FREE_PLAN,
            previousPlanId: sub.planId,
          },
        });
      return count;
    });
    if (!done) continue;
    closed++;
    await notifyOwners(sub.workspaceId, {
      type: "billing.ended",
      title: `Your ${sub.plan.name} plan has ended`,
      body: "Your practice is now on the Free plan. Everything you have stays.",
      link: "/pro/billing",
    });
  }
  return closed;
}
