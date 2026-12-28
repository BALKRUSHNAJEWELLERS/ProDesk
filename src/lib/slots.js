// Pure slot arithmetic, shared by server and browser code. All weekly hours are India time: Asia/Kolkata is a
// fixed UTC+5:30 with no daylight saving, so a constant offset is exact.
const IST = 330 * 60_000;
const DAY = 86400_000;
const MIN = 60_000;

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const MIN_NOTICE_MS = 2 * 3600_000; // clients cannot book a slot starting sooner than this
export const MAX_DAYS_AHEAD = 60;

/** Start of the India calendar day containing `t`, as a UTC timestamp. */
export const istDayStart = (t) => Math.floor((+t + IST) / DAY) * DAY - IST;
const istWeekday = (dayStart) => new Date(dayStart + IST).getUTCDay();

/**
 * Open slots between `from` and `to`.
 * @param {{ rules: {weekday:number,startMin:number,endMin:number}[], minutes: number,
 *           busy: {startsAt: Date|string, endsAt: Date|string}[], from: Date|number, to: Date|number }} o
 * @returns {{ startsAt: Date, endsAt: Date }[]} in time order
 */
export function openSlots({ rules, minutes, busy, from, to }) {
  const taken = busy.map((b) => [+new Date(b.startsAt), +new Date(b.endsAt)]);
  const out = [];
  for (let day = istDayStart(from); day < +to; day += DAY) {
    const todays = rules.filter((r) => r.weekday === istWeekday(day)).sort((a, b) => a.startMin - b.startMin);
    for (const r of todays) {
      for (let m = r.startMin; m + minutes <= r.endMin; m += minutes) {
        const s = day + m * MIN,
          e = s + minutes * MIN;
        if (s < +from || s >= +to) continue;
        if (taken.some(([bs, be]) => bs < e && be > s)) continue;
        out.push({ startsAt: new Date(s), endsAt: new Date(e) });
      }
    }
  }
  return out;
}

export const minToTime = (m) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const timeToMin = (t) => {
  const [h, m] = String(t).split(":").map(Number);
  return h * 60 + m;
};

/** [1,2,3,4,5] -> "Mon–Fri"; [1,3] -> "Mon, Wed" (week read from Monday). */
export function formatDays(days) {
  const order = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d));
  if (order.length === 7) return "Every day";
  const pos = (d) => (d + 6) % 7;
  const runs = [];
  for (const d of order) {
    const last = runs.at(-1);
    if (last && pos(d) === pos(last.at(-1)) + 1) last.push(d);
    else runs.push([d]);
  }
  const short = (d) => WEEKDAYS[d].slice(0, 3);
  return runs
    .flatMap((r) => (r.length > 2 ? [`${short(r[0])}–${short(r.at(-1))}`] : r.map(short)))
    .join(", ");
}
