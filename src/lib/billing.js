// Plan and renewal rules without any database access, shared by the server and the screens.
export const FREE_PLAN = "free";
/** A failed renewal keeps the plan for this long, so a declined card does not stop a practice overnight. */
export const GRACE_DAYS = 7;
const DAY = 86400_000;
const MONTHS = { MONTHLY: 1, ANNUAL: 12 };

/** `n` months after `date`, staying inside the month: 31 January + 1 month = 28 (or 29) February. */
export function addMonths(date, n) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** The first renewal date after `after`, counted from `anchor` so that dates do not drift. */
export function nextRenewal(anchor, after, interval) {
  const step = MONTHS[interval];
  if (!step) throw new Error(`Unknown billing interval: ${interval}`);
  let n = step;
  while (addMonths(anchor, n) <= after) n += step;
  return addMonths(anchor, n);
}

/** When a subscription stops counting, or null if it has no end. */
export function endsAt(sub) {
  if (!sub?.currentPeriodEnd) return null;
  const grace = sub.source === "GATEWAY" && !sub.cancelAtPeriodEnd ? GRACE_DAYS * DAY : 0;
  return new Date(+new Date(sub.currentPeriodEnd) + grace);
}

/** Does this subscription give its plan right now? Checked on every use, so a late job never extends a plan. */
export function isCurrent(sub, now = new Date()) {
  if (!sub || sub.status === "EXPIRED") return false;
  const end = endsAt(sub);
  return !end || end > now;
}

/** "upgrade" | "downgrade" | "interval" | null (nothing changes). Plans are ordered by `rank`. */
export function changeKind(from, to) {
  if (to.rank !== from.rank) return to.rank > from.rank ? "upgrade" : "downgrade";
  return from.interval && to.interval && from.interval !== to.interval ? "interval" : null;
}

/** The three things a plan limits. `field` is the column in the plans table; null there means unlimited. */
export const LIMITS = {
  members: { field: "maxMembers", label: "Team members" },
  storageMb: { field: "maxStorageMb", label: "Document storage" },
  clients: { field: "maxClients", label: "Active clients" },
};
export const planLimits = (plan) => ({
  members: plan.maxMembers,
  storageMb: plan.maxStorageMb,
  clients: plan.maxClients,
});

export const fmtMb = (mb) =>
  mb >= 1024
    ? `${Number((mb / 1024).toFixed(1))} GB`
    : `${mb > 0 && mb < 1 ? "less than 1" : Math.round(mb)} MB`;
export const fmtLimit = (kind, n) =>
  n == null ? "Unlimited" : kind === "storageMb" ? fmtMb(n) : new Intl.NumberFormat("en-IN").format(n);
export const fmtPaise = (p) =>
  p == null
    ? "Not set"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: p % 100 ? 2 : 0,
        maximumFractionDigits: 2,
      }).format(p / 100);
