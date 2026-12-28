import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { requirePro } from "@/server/page-session";
import { can } from "@/server/policy";
import { listAppointments } from "@/server/modules/appointments";
import { listTimeOff } from "@/server/modules/availability";
import { listTasks } from "@/server/modules/tasks";
import { listAssignees } from "@/server/modules/workspaces";
import { addDays, dayStart, daysInView, isDay, step } from "@/lib/calendar";
import { istDate, now } from "@/lib/dates";
import { fmtDay, fmtTime } from "@/lib/format";

export const metadata = { title: "Calendar" };

const VIEWS = { month: "Month", week: "Week", day: "Day" };
const TONES = {
  appointment: "bg-sky-100 text-royal-700 hover:bg-sky-200",
  task: "bg-amber-50 text-ink-900 hover:bg-amber-100",
  off: "bg-ink-100 text-ink-700",
};
const LIMIT = 500;
const title = (view, date, days) => {
  const f = (d, o) =>
    new Intl.DateTimeFormat("en-IN", { ...o, timeZone: "Asia/Kolkata" }).format(dayStart(d));
  if (view === "month") return f(date, { month: "long", year: "numeric" });
  if (view === "day") return f(date, { dateStyle: "full" });
  return `${f(days[0], { day: "numeric", month: "short" })} to ${f(days.at(-1), { dateStyle: "medium" })}`;
};

const Entry = ({ e, wrap }) => {
  const cls = `block rounded px-1.5 py-0.5 text-xs ${wrap ? "py-1.5 text-sm [overflow-wrap:anywhere]" : "truncate"} ${TONES[e.kind]}`;
  const text = (
    <>
      {e.time && <span className="font-semibold">{e.time} </span>}
      {e.label}
    </>
  );
  return e.href ? (
    <Link href={e.href} className={cls} title={e.label}>
      {text}
    </Link>
  ) : (
    <span className={cls}>{text}</span>
  );
};

export default async function Page({ searchParams }) {
  const [ctx, sp] = await Promise.all([requirePro(), searchParams]);
  const today = istDate(now());
  const view = Object.hasOwn(VIEWS, sp.view ?? "") ? sp.view : "month";
  const date = isDay(sp.date) ? sp.date : today;
  const days = daysInView(view, date);
  const members = await listAssignees(ctx);
  const who = members.some((m) => m.userId === sp.who) ? sp.who : undefined;
  const from = dayStart(days[0]);
  const to = new Date(+dayStart(addDays(days.at(-1), 1)) - 1);

  const [appts, tasks, off] = await Promise.all([
    listAppointments(ctx, { status: "SCHEDULED", from, to, assignee: who }, { limit: LIMIT }),
    listTasks(ctx, { state: "open", dueAfter: from, dueBefore: to, assignee: who }, { limit: LIMIT }),
    !who || who === ctx.user.id ? listTimeOff(ctx.user.id, { from, to }) : [],
  ]);
  const byDay = Object.fromEntries(days.map((d) => [d, []]));
  for (const t of off)
    for (const d of days)
      if (dayStart(d) < t.endsAt && dayStart(addDays(d, 1)) > t.startsAt)
        byDay[d].push({ id: `o${t.id}`, kind: "off", label: t.note ? `Time off: ${t.note}` : "Time off" });
  for (const a of appts.items)
    byDay[istDate(a.startsAt)]?.push({
      id: a.id,
      kind: "appointment",
      time: fmtTime(a.startsAt),
      label: members.length > 1 && !who ? `${a.title} (${a.assigneeName ?? "former member"})` : a.title,
      href: `/pro/appointments/${a.id}`,
    });
  for (const t of tasks.items)
    byDay[istDate(t.dueAt)]?.push({
      id: t.id,
      kind: "task",
      label: `Due: ${t.title}${t.clientName ? ` (${t.clientName})` : ""}`,
      href: t.clientRecordId ? `/pro/clients/${t.clientRecordId}?tab=tasks` : "/pro/tasks",
    });

  const href = (o) =>
    `/pro/calendar?${new URLSearchParams({ view, date, ...(who && { who }), ...o }).toString()}`;
  const canEdit = can(ctx.role, "appointments:write");
  const listed = view === "day" ? days : days.filter((d) => byDay[d].length || d === today);
  return (
    <>
      <PageHeader
        title="Calendar"
        description="Appointments, task deadlines and your time off."
        actions={canEdit && <Button href={`/pro/appointments?date=${date}#new`}>New appointment</Button>}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            href={href({ date: step(view, date, -1) })}
            variant="secondary"
            size="sm"
            aria-label="Earlier"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <Button href={href({ date: today })} variant="secondary" size="sm">
            Today
          </Button>
          <Button href={href({ date: step(view, date, 1) })} variant="secondary" size="sm" aria-label="Later">
            <ChevronRight className="size-4" aria-hidden />
          </Button>
          <h3 className="ml-1 text-lg" aria-live="polite">
            {title(view, date, days)}
          </h3>
        </div>
        <nav aria-label="View" className="flex gap-1">
          {Object.entries(VIEWS).map(([v, label]) => (
            <Button
              key={v}
              href={href({ view: v })}
              size="sm"
              variant={v === view ? "primary" : "ghost"}
              aria-current={v === view ? "page" : undefined}
            >
              {label}
            </Button>
          ))}
        </nav>
      </div>
      {members.length > 1 && (
        <nav aria-label="Whose calendar" className="mb-4 flex flex-wrap gap-1.5 text-sm">
          {[{ userId: undefined, name: "Everyone" }, ...members].map((m) => (
            <Link
              key={m.name + m.userId}
              href={`/pro/calendar?${new URLSearchParams({ view, date, ...(m.userId && { who: m.userId }) })}`}
              aria-current={m.userId === who ? "true" : undefined}
              className={`rounded-full border px-3 py-1 ${m.userId === who ? "border-royal-600 bg-royal-600 text-white" : "border-ink-300 bg-white hover:bg-sky-100"}`}
            >
              {m.name}
            </Link>
          ))}
        </nav>
      )}
      {(appts.nextCursor || tasks.nextCursor) && (
        <p className="mb-4 text-sm text-ink-700">
          This period has more entries than fit here. Choose a shorter view to see them all.
        </p>
      )}
      {view !== "day" && (
        <Card className="hidden overflow-hidden md:block">
          <div className="grid grid-cols-7 gap-px bg-ink-200">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="bg-sky-50 px-2 py-1.5 text-xs font-medium text-ink-500">
                {d}
              </div>
            ))}
            {days.map((d) => {
              const list = byDay[d];
              const max = view === "month" ? 4 : 50;
              const outside = view === "month" && d.slice(0, 7) !== date.slice(0, 7);
              return (
                <div
                  key={d}
                  className={`min-w-0 space-y-1 p-1.5 ${view === "month" ? "min-h-28" : "min-h-96"} ${outside ? "bg-ink-100/50" : "bg-white"}`}
                >
                  <Link
                    href={href({ view: "day", date: d })}
                    aria-label={`${fmtDay(dayStart(d))}, ${list.length} entries`}
                    className={`inline-grid size-6 place-items-center rounded-full text-xs hover:bg-sky-200 ${d === today ? "bg-royal-600 font-semibold text-white" : outside ? "text-ink-500" : "text-ink-900"}`}
                  >
                    {Number(d.slice(8))}
                  </Link>
                  {list.slice(0, max).map((e) => (
                    <Entry key={e.id} e={e} wrap={view === "week"} />
                  ))}
                  {list.length > max && (
                    <Link
                      href={href({ view: "day", date: d })}
                      className="block px-1.5 text-xs text-royal-700 hover:underline"
                    >
                      {list.length - max} more
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}
      {/* On a phone, and for a single day: a list instead of a grid */}
      <div className={`space-y-3 ${view === "day" ? "max-w-3xl" : "md:hidden"}`}>
        {listed.map((d) => (
          <Card key={d} className="p-4">
            <h4 className="mb-2 font-sans text-sm font-semibold">
              {fmtDay(dayStart(d))}
              {d === today && <span className="ml-2 font-normal text-royal-700">Today</span>}
            </h4>
            {byDay[d].length ? (
              <div className="space-y-1.5">
                {byDay[d].map((e) => (
                  <Entry key={e.id} e={e} wrap />
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-500">Nothing planned.</p>
            )}
          </Card>
        ))}
        {!listed.length && <Card className="p-4 text-sm text-ink-500">Nothing planned in this period.</Card>}
      </div>
    </>
  );
}
