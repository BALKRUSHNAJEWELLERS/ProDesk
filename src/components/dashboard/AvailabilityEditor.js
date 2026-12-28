"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { api } from "@/lib/api-client";
import { minToTime, timeToMin, WEEKDAYS } from "@/lib/slots";

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const LENGTHS = [15, 20, 30, 45, 60, 90, 120];

/** Weekly bookable hours plus consultation length. Saves the whole week at once. */
export function AvailabilityEditor({ initial }) {
  const router = useRouter();
  const [minutes, setMinutes] = useState(initial.consultationMinutes);
  const [rules, setRules] = useState(() =>
    initial.rules.map((r, i) => ({
      key: i,
      weekday: r.weekday,
      start: minToTime(r.startMin),
      end: minToTime(r.endMin % 1440),
    })),
  );
  const [state, setState] = useState({ busy: false, error: null, ok: false });
  const edit = (fn) => {
    setRules(fn);
    setState({ busy: false, error: null, ok: false });
  };
  const add = (weekday) =>
    edit((rs) => {
      const last = rs.filter((r) => r.weekday === weekday).at(-1);
      const key = Math.max(-1, ...rs.map((r) => r.key)) + 1;
      return [...rs, { key, weekday, start: last ? last.end : "10:00", end: last ? "20:00" : "18:00" }];
    });
  const change = (key, patch) => edit((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function save(e) {
    e.preventDefault();
    if (rules.some((r) => !r.start || !r.end))
      return setState({ busy: false, error: "Fill in every start and end time", ok: false });
    setState({ busy: true, error: null, ok: false });
    try {
      await api("/api/professionals/me/availability", {
        method: "PUT",
        body: {
          consultationMinutes: Number(minutes),
          // 00:00 as an end time means midnight at the end of the day
          rules: rules.map((r) => ({
            weekday: r.weekday,
            startMin: timeToMin(r.start),
            endMin: timeToMin(r.end) || 1440,
          })),
        },
      });
      setState({ busy: false, error: null, ok: true });
      router.refresh();
    } catch (err) {
      setState({ busy: false, error: Object.values(err.fields ?? {})[0] ?? err.message, ok: false });
    }
  }

  return (
    <form method="post" onSubmit={save} className="space-y-5" noValidate>
      <div className="max-w-xs">
        <Field id="minutes" label="Length of one consultation">
          <Select
            id="minutes"
            value={minutes}
            onChange={(e) => {
              setMinutes(e.target.value);
              setState({ busy: false, error: null, ok: false });
            }}
          >
            {[...new Set([...LENGTHS, initial.consultationMinutes])]
              .sort((a, b) => a - b)
              .map((m) => (
                <option key={m} value={m}>
                  {m} minutes
                </option>
              ))}
          </Select>
        </Field>
      </div>
      <ul className="divide-y divide-ink-100 border-y border-ink-100">
        {ORDER.map((d) => {
          const mine = rules.filter((r) => r.weekday === d);
          return (
            <li key={d} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
              <span className="w-full pt-2 text-sm font-medium text-navy-900 sm:w-28">{WEEKDAYS[d]}</span>
              <div className="min-w-0 basis-full space-y-2 sm:flex-1">
                {!mine.length && <p className="pt-2 text-sm text-ink-500">Not available</p>}
                {mine.map((r) => (
                  <div key={r.key} className="flex items-center gap-1 sm:gap-2">
                    <Input
                      type="time"
                      step="300"
                      aria-label={`${WEEKDAYS[d]} from`}
                      value={r.start}
                      onChange={(e) => change(r.key, { start: e.target.value })}
                      className="w-32 min-w-0 max-sm:px-2"
                    />
                    <span className="text-sm text-ink-500">to</span>
                    <Input
                      type="time"
                      step="300"
                      aria-label={`${WEEKDAYS[d]} until`}
                      value={r.end}
                      onChange={(e) => change(r.key, { end: e.target.value })}
                      className="w-32 min-w-0 max-sm:px-2"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${WEEKDAYS[d]} ${r.start} to ${r.end}`}
                      onClick={() => edit((rs) => rs.filter((x) => x.key !== r.key))}
                    >
                      <X className="size-4" aria-hidden />
                    </Button>
                  </div>
                ))}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Add hours on ${WEEKDAYS[d]}`}
                onClick={() => add(d)}
              >
                <Plus className="size-4" aria-hidden /> Add hours
              </Button>
            </li>
          );
        })}
      </ul>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="text-sm text-ok">
          Hours saved. Existing bookings are not changed.
        </p>
      )}
      <Button type="submit" disabled={state.busy}>
        {state.busy ? "Saving…" : "Save hours"}
      </Button>
    </form>
  );
}
