// Repeat arithmetic for tasks, on the India calendar (fixed UTC+5:30, no daylight saving).
const IST = 330 * 60_000;
const DAY = 86400_000;
const MONTHS = { MONTHLY: 1, QUARTERLY: 3, HALF_YEARLY: 6, YEARLY: 12 };

export const RECURRENCES = [
  ["WEEKLY", "Every week"],
  ["MONTHLY", "Every month"],
  ["QUARTERLY", "Every 3 months"],
  ["HALF_YEARLY", "Every 6 months"],
  ["YEARLY", "Every year"],
];
export const recurrenceLabel = (r) => RECURRENCES.find(([v]) => v === r)?.[1] ?? null;

function addMonths(anchor, n) {
  const d = new Date(+anchor + IST);
  const first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0)).getUTCDate();
  const timeOfDay = (+anchor + IST) % DAY;
  return new Date(first + (Math.min(d.getUTCDate(), last) - 1) * DAY + timeOfDay - IST);
}

/**
 * First occurrence after `current`. Counted from the anchor, so a task due on the 31st becomes the 28th in
 * February and goes back to the 31st in March. It never skips a period: a late filing is still due.
 */
export function nextOccurrence(recurrence, anchor, current) {
  if (recurrence === "WEEKLY") {
    const weeks = Math.floor((+current - +anchor) / (7 * DAY)) + 1;
    return new Date(+anchor + Math.max(1, weeks) * 7 * DAY);
  }
  const step = MONTHS[recurrence];
  for (let n = step; ; n += step) {
    const d = addMonths(anchor, n);
    if (d > current) return d;
  }
}
