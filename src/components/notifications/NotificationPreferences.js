"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api-client";
import { CATEGORIES, REMINDER_CHOICES } from "@/lib/notifications";

/** Which categories also go to email and devices, and when to be reminded of appointments. */
export function NotificationPreferences({ initial, reminders = true }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [state, setState] = useState({ busy: false, error: null, ok: false });
  const { channels } = initial;
  const columns = [channels.email && ["emailOff", "Email"], channels.push && ["pushOff", "Push"]].filter(
    Boolean,
  );

  const toggle = (key, value) => {
    setV((o) => ({
      ...o,
      [key]: o[key].includes(value) ? o[key].filter((x) => x !== value) : [...o[key], value],
    }));
    setState({ busy: false, error: null, ok: false });
  };
  async function save(e) {
    e.preventDefault();
    setState({ busy: true, error: null, ok: false });
    try {
      const { emailOff, pushOff, reminderMinutes } = v;
      await api("/api/notifications/settings", {
        method: "PUT",
        body: { emailOff, pushOff, reminderMinutes },
      });
      setState({ busy: false, error: null, ok: true });
      router.refresh();
    } catch (err) {
      setState({ busy: false, error: err.message, ok: false });
    }
  }
  return (
    <form method="post" onSubmit={save} className="space-y-6">
      {columns.length ? (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-ink-500">
            <tr>
              <th className="pb-2 font-medium">Tell me about</th>
              {columns.map(([k, label]) => (
                <th key={k} className="w-16 pb-2 text-center font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100 border-y border-ink-100">
            {CATEGORIES.map(([id, label, hint]) => (
              <tr key={id}>
                <th scope="row" className="py-2.5 pr-3 font-normal">
                  <span className="font-medium text-ink-900">{label}</span>
                  <span className="block text-xs text-ink-500">{hint}</span>
                </th>
                {columns.map(([k, channel]) => (
                  <td key={k} className="text-center">
                    <input
                      type="checkbox"
                      className="size-4 accent-royal-600"
                      aria-label={`${label}: ${channel}`}
                      checked={!v[k].includes(id)}
                      onChange={() => toggle(k, id)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-ink-700">
          Email and push are not set up yet, so everything arrives in the app.
        </p>
      )}
      {reminders && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-ink-900">Remind me of appointments</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {REMINDER_CHOICES.map(([m, label]) => (
              <label key={m} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-royal-600"
                  checked={v.reminderMinutes.includes(m)}
                  onChange={() => toggle("reminderMinutes", m)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="text-sm text-ok">
          Saved
        </p>
      )}
      <Button type="submit" disabled={state.busy}>
        {state.busy ? "Saving…" : "Save choices"}
      </Button>
    </form>
  );
}
