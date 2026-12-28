"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtDay, fmtTime } from "@/lib/format";

/**
 * Pick one open slot. Slots are fetched live (never cached); the server re-checks the choice on submit.
 * Calls onChange(isoString | null). Change `key` or `refresh` to reload. `url` replaces the public slots of `slug`.
 */
export function SlotPicker({ slug, url, value, onChange, refresh = 0, emptyText, unpublished }) {
  const [state, setState] = useState({ loading: true, items: [], error: null });
  const source = url ?? `/api/professionals/${slug}/slots`;
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    let live = true;
    api(`${source}?days=28`)
      .then((r) => live && setState({ loading: false, items: r.items, published: r.published, error: null }))
      .catch((e) => live && setState({ loading: false, items: [], error: e.message }));
    return () => {
      live = false;
    };
  }, [source, refresh]);

  const days = useMemo(() => {
    const m = new Map();
    for (const s of state.items) {
      const k = fmtDay(s.startsAt);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(s);
    }
    return [...m];
  }, [state.items]);

  if (state.loading) return <p className="text-sm text-ink-500">Loading available times…</p>;
  if (state.error)
    return (
      <p role="alert" className="text-sm text-danger">
        {state.error}
      </p>
    );
  // This person publishes no hours at all, so there is nothing to pick from
  if (state.published === false && unpublished) return unpublished;
  if (!days.length)
    return (
      <p className="rounded-lg bg-sky-50 p-3 text-sm text-ink-700">
        {emptyText ?? "No open times are published. Send your request and the professional will suggest one."}
      </p>
    );

  const day = days.some(([d]) => d === picked) ? picked : days[0][0];
  const slots = days.find(([d]) => d === day)[1];
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Day" className="flex gap-2 overflow-x-auto pb-1">
        {days.map(([d]) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === day}
            onClick={() => {
              setPicked(d);
              onChange(null);
            }}
            className={`shrink-0 rounded-lg border px-3 py-1.5 text-sm ${
              d === day
                ? "border-royal-600 bg-royal-600 text-white"
                : "border-ink-300 bg-white text-ink-700 hover:bg-sky-100"
            }`}
          >
            {d}
          </button>
        ))}
      </div>
      <div
        role="group"
        aria-label={`Times on ${day}`}
        className="grid max-h-44 grid-cols-3 gap-2 overflow-y-auto"
      >
        {slots.map((s) => {
          const on = value === s.startsAt;
          return (
            <button
              key={s.startsAt}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? null : s.startsAt)}
              className={`rounded-lg border px-2 py-1.5 text-sm ${
                on
                  ? "border-royal-600 bg-royal-600 text-white"
                  : "border-ink-300 bg-white text-navy-900 hover:bg-sky-100"
              }`}
            >
              {fmtTime(s.startsAt)}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-ink-500">Times are in India Standard Time.</p>
    </div>
  );
}
