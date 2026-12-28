import { Card } from "./Card";

export function PageHeader({ title, description, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-2xl">{title}</h2>
        {description && <p className="mt-1 max-w-2xl text-sm text-ink-500">{description}</p>}
      </div>
      <div className="flex gap-2">{actions}</div>
    </div>
  );
}

const toneBar = { info: "bg-royal-600", success: "bg-ok", warning: "bg-warn", danger: "bg-danger" };
export function StatCard({ label, value, hint, tone = "info" }) {
  return (
    <Card className="relative h-full overflow-hidden p-5">
      <span className={`absolute inset-y-0 left-0 w-1 ${toneBar[tone]}`} />
      <p className="text-sm text-ink-500">{label}</p>
      <p className="mt-1 font-display text-3xl text-navy-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
    </Card>
  );
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      {Icon && (
        <span className="grid size-12 place-items-center rounded-full bg-sky-100 text-royal-600">
          <Icon className="size-6" aria-hidden />
        </span>
      )}
      <h3 className="text-lg">{title}</h3>
      <p className="max-w-sm text-sm text-ink-500">{text}</p>
      {action}
    </div>
  );
}

export function Avatar({ name, size = "size-10" }) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span
      className={`grid ${size} shrink-0 place-items-center rounded-full bg-sky-200 text-sm font-semibold text-navy-900`}
      aria-hidden
    >
      {initials}
    </span>
  );
}

export function Progress({ value }) {
  return (
    <div
      className="h-2 w-full rounded-full bg-ink-100"
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-2 rounded-full bg-royal-600" style={{ width: `${value}%` }} />
    </div>
  );
}

export function PrototypeNote() {
  return (
    <p className="mb-4 rounded-lg border border-dashed border-sky-300 bg-sky-50 px-3 py-2 text-xs text-ink-700">
      <strong>Prototype:</strong> layout and sample data only. Buttons are not connected to any functionality
      yet.
    </p>
  );
}

export function Steps({ steps, current }) {
  return (
    <ol className="flex flex-wrap gap-2 text-xs">
      {steps.map((s, i) => (
        <li
          key={s}
          className={`rounded-full px-3 py-1 font-medium ${i < current ? "bg-emerald-50 text-ok" : i === current ? "bg-royal-600 text-white" : "bg-ink-100 text-ink-500"}`}
        >
          {i + 1}. {s}
        </li>
      ))}
    </ol>
  );
}

export function MonthGrid({ month = "January 2027", startOffset = 4, days = 31, events = {} }) {
  const cells = Array.from({ length: startOffset + days }, (_, i) =>
    i < startOffset ? null : i - startOffset + 1,
  );
  return (
    <div>
      <p className="mb-3 font-display text-lg">{month}</p>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-ink-200 bg-ink-200 text-xs">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="bg-sky-50 px-2 py-1.5 font-medium text-ink-500">
            {d}
          </div>
        ))}
        {cells.map((d, i) => (
          <div key={i} className="min-h-16 bg-white p-1.5 md:min-h-20">
            {d && <span className="text-ink-700">{d}</span>}
            {d && events[d] && (
              <span className="mt-1 block truncate rounded bg-sky-100 px-1 py-0.5 text-[11px] text-royal-700">
                {events[d]}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Tabs({ items, active }) {
  return (
    <div role="tablist" className="mb-4 flex gap-1 border-b border-ink-200">
      {items.map((t) => (
        <span
          key={t}
          role="tab"
          aria-selected={t === active}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${t === active ? "border-royal-600 text-royal-700" : "border-transparent text-ink-500"}`}
        >
          {t}
        </span>
      ))}
    </div>
  );
}
