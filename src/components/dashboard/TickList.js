"use client";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendOrQueue } from "@/pwa/offline";

/**
 * Checklist saved one tick at a time (PATCH { index, done }). `items`: [{ title, done }]. With `queueLabel` ticks
 * made without a connection are kept and sent later.
 */
export function TickList({ items, endpoint, workspaceId, disabled, queueLabel, label = "Checklist" }) {
  const router = useRouter();
  const [error, setError] = useState(null);
  const [queued, setQueued] = useState({ items, ticks: {} });
  const ticks = queued.items === items ? queued.ticks : {}; // new data from the server replaces them
  const [pending, start] = useTransition();
  const [shown, tick] = useOptimistic(
    items.map((i, n) => (n in ticks ? { ...i, done: ticks[n] } : i)),
    (list, { index, done }) => list.map((i, n) => (n === index ? { ...i, done } : i)),
  );
  const toggle = (index, done) =>
    start(async () => {
      tick({ index, done });
      setError(null);
      try {
        const { queued: later } = await sendOrQueue(
          { path: endpoint, method: "PATCH", body: { index, done }, workspaceId },
          queueLabel && { label: queueLabel, queuedBody: { title: items[index].title } },
        );
        if (later) setQueued({ items, ticks: { ...ticks, [index]: done } });
        else router.refresh();
      } catch (e) {
        setError(e.message);
      }
    });
  return (
    <fieldset className="space-y-1.5" disabled={disabled} aria-busy={pending}>
      <legend className="mb-1.5 text-xs font-medium text-ink-500">
        {label}: {shown.filter((i) => i.done).length} of {shown.length} done
      </legend>
      {shown.map((i, n) => (
        <label key={n} className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={i.done}
            onChange={(e) => toggle(n, e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-royal-600"
          />
          <span className={i.done ? "text-ink-500 line-through" : "text-ink-900"}>{i.title}</span>
        </label>
      ))}
      {Object.keys(ticks).length > 0 && <p className="text-xs text-ink-500">Waiting to be sent</p>}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
