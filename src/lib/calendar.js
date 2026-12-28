// Calendar arithmetic on India dates written as "YYYY-MM-DD". Plain date strings avoid time zone surprises.
const DAY = 86400_000;
const at = (d) => Date.parse(`${d}T00:00:00Z`);
const iso = (t) => new Date(t).toISOString().slice(0, 10);

export const isDay = (d) =>
  /^\d{4}-\d{2}-\d{2}$/.test(d ?? "") && !Number.isNaN(at(d)) && iso(at(d)) === d && d > "2000" && d < "2100";
export const addDays = (d, n) => iso(at(d) + n * DAY);
/** The Monday of the week containing `d`. */
export const weekStart = (d) => addDays(d, -((new Date(at(d)).getUTCDay() + 6) % 7));
export const monthStart = (d) => `${d.slice(0, 7)}-01`;
export const addMonths = (d, n) => {
  const [y, m] = d.split("-").map(Number);
  return iso(Date.UTC(y, m - 1 + n, 1));
};

/** Days shown for a view: whole weeks for "month", seven days for "week", one for "day". */
export function daysInView(view, d) {
  if (view === "day") return [d];
  const first = weekStart(view === "month" ? monthStart(d) : d);
  const last = view === "month" ? addDays(weekStart(addDays(addMonths(d, 1), -1)), 6) : addDays(first, 6);
  const out = [];
  for (let x = first; x <= last; x = addDays(x, 1)) out.push(x);
  return out;
}
export const step = (view, d, n) =>
  view === "month" ? addMonths(d, n) : addDays(d, (view === "week" ? 7 : 1) * n);

/** Midnight in India at the start of the day, as a Date. */
export const dayStart = (d) => new Date(`${d}T00:00:00+05:30`);
