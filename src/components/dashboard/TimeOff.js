"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { api } from "@/lib/api-client";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { istInput } from "@/lib/dates";

/** "3 Jan 2027", "3 Jan 2027 to 9 Jan 2027", or with times when it is not whole days. */
export function timeOffLabel({ startsAt, endsAt }) {
  const midnight = (d) => istInput(d).endsWith("T00:00");
  if (!midnight(startsAt) || !midnight(endsAt)) return `${fmtDateTime(startsAt)} to ${fmtDateTime(endsAt)}`;
  const first = fmtDate(startsAt),
    last = fmtDate(+new Date(endsAt) - 1);
  return first === last ? first : `${first} to ${last}`;
}

/** Leave, holidays and half days on top of the weekly hours. */
export function TimeOff({ items }) {
  const router = useRouter();
  const [state, setState] = useState({ busy: false, fields: {}, error: null, ok: null });
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== ""));
    if (!d.from)
      return setState({ busy: false, fields: { from: "Choose the first day" }, error: null, ok: null });
    setState({ busy: true, fields: {}, error: null, ok: null });
    try {
      const { appointments: n } = await api("/api/professionals/me/time-off", { method: "POST", body: d });
      setState({
        busy: false,
        fields: {},
        error: null,
        ok: n
          ? `Added. You still have ${n} ${n === 1 ? "appointment" : "appointments"} in this period; move or cancel ${n === 1 ? "it" : "them"} if you will be away.`
          : "Added",
      });
      form.reset();
      router.refresh();
    } catch (err) {
      setState({ busy: false, fields: err.fields ?? {}, error: err.message, ok: null });
    }
  }
  const { fields } = state;
  return (
    <div className="space-y-5">
      {items.length > 0 && (
        <ul className="divide-y divide-ink-100 border-y border-ink-100">
          {items.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="font-medium">{timeOffLabel(t)}</span>
                {t.note && <span className="block truncate text-ink-500">{t.note}</span>}
              </span>
              <ApiButton
                endpoint={`/api/professionals/me/time-off/${t.id}`}
                method="DELETE"
                label="Remove"
                variant="ghost"
              />
            </li>
          ))}
        </ul>
      )}
      <form method="post" onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="off-from" label="First day" error={fields.from}>
            <Input id="off-from" name="from" type="date" />
          </Field>
          <Field id="off-to" label="Last day" hint="Leave empty for one day" error={fields.to}>
            <Input id="off-to" name="to" type="date" />
          </Field>
          <Field
            id="off-start"
            label="From time (optional)"
            hint="Leave empty for whole days"
            error={fields.startTime}
          >
            <Input id="off-start" name="startTime" type="time" />
          </Field>
          <Field id="off-end" label="Until time (optional)" error={fields.endTime}>
            <Input id="off-end" name="endTime" type="time" />
          </Field>
        </div>
        <Field id="off-note" label="Note (only you see this)" error={fields.note}>
          <Input id="off-note" name="note" maxLength={200} placeholder="e.g. Diwali" />
        </Field>
        {state.error && !Object.keys(fields).length && (
          <p role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p role="status" className="text-sm text-ok">
            {state.ok}
          </p>
        )}
        <Button type="submit" disabled={state.busy}>
          {state.busy ? "Adding…" : "Add time off"}
        </Button>
      </form>
    </div>
  );
}
