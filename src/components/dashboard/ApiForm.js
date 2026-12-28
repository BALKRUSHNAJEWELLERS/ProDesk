"use client";
import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { sendOrQueue } from "@/pwa/offline";
import { endOfDay, fromIstInput } from "@/lib/dates";

function coerce(field, raw) {
  if (field.type === "checkbox") return Boolean(raw);
  const v = typeof raw === "string" ? raw.trim() : raw;
  // Lists: an emptied box means "none", so an edit can clear them
  if (field.type === "tags" || field.type === "lines")
    return String(v ?? "")
      .split(field.type === "tags" ? "," : "\n")
      .map((t) => t.trim())
      .filter(Boolean);
  if (v === "" || v === undefined || v === null) return field.nullable ? null : field.empty;
  if (field.type === "number") return Number(v);
  if (field.type === "deadline") return endOfDay(v).toISOString();
  if (field.type === "datetime-local") return fromIstInput(v).toISOString();
  return v;
}

/**
 * Generic JSON form for dashboard actions. `fields`: [{ name, label, type, options, required, hint, value,
 * nullable, empty (sent instead of nothing for an emptied box), placeholder, suggestions }]. Besides HTML input types: "tags" (comma separated), "lines" (one item per line)
 * and "deadline" (a date, saved as the end of that day in India). On success the page data is refreshed, or
 * the browser goes to `redirectTo`, where {a.b} is filled in from the response, e.g. "/pro/clients/{client.id}".
 * `queueLabel`: for creating something whose endpoint accepts an `id`. Without a connection it is kept and sent
 * later; the id chosen here makes sure that it is created once.
 */
export function ApiForm({
  endpoint,
  method = "POST",
  fields,
  submitLabel = "Save",
  successMessage = "Saved",
  resetOnSuccess = false,
  workspaceId,
  extra,
  redirectTo,
  queueLabel,
  className = "",
}) {
  const router = useRouter();
  const uid = useId(); // several forms can share a page
  const [state, setState] = useState({ busy: false, error: null, fields: {}, ok: false });
  const newId = useRef(null);

  async function onSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    if (queueLabel) newId.current ??= globalThis.crypto?.randomUUID?.() ?? null;
    const body = { ...extra, ...(newId.current && { id: newId.current }) };
    for (const f of fields) {
      const raw = f.type === "checkbox" ? data.get(f.name) === "on" : data.get(f.name);
      const v = coerce(f, raw);
      if (v !== undefined) body[f.name] = v;
    }
    const fail = (error, errors) => {
      setState({ busy: false, error, fields: errors, ok: false });
      const first = fields.find((f) => errors[f.name]);
      if (first) form.elements.namedItem(first.name)?.focus(); // long forms: bring the problem into view
    };
    const missing = fields.filter((f) => f.required && body[f.name] == null);
    if (missing.length)
      return fail(null, Object.fromEntries(missing.map((f) => [f.name, "This field is required"])));
    setState({ busy: true, error: null, fields: {}, ok: false });
    try {
      const { json, queued } = await sendOrQueue(
        { path: endpoint, method, body, workspaceId },
        queueLabel && { label: `${queueLabel}: ${String(body.title ?? body.body ?? "").slice(0, 80)}` },
      );
      newId.current = null;
      if (queued) {
        if (resetOnSuccess) form.reset();
        return setState({ busy: false, error: null, fields: {}, ok: "queued" });
      }
      if (redirectTo)
        return router.push(
          redirectTo.replace(/\{([\w.]+)\}/g, (_, path) => path.split(".").reduce((o, k) => o?.[k], json)),
        );
      setState({ busy: false, error: null, fields: {}, ok: true });
      if (resetOnSuccess) form.reset();
      router.refresh();
    } catch (err) {
      fail(err.message, err.fields ?? {});
    }
  }

  return (
    <form method="post" onSubmit={onSubmit} className={`space-y-4 ${className}`} noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => {
          const common = {
            id: `${uid}-${f.name}`,
            name: f.name,
            required: f.required,
            placeholder: f.placeholder,
            defaultValue: f.value ?? undefined,
          };
          const wide = f.type === "textarea" || f.type === "lines" || f.wide;
          return (
            <div key={f.name} className={wide ? "sm:col-span-2" : ""}>
              {f.type === "checkbox" ? (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={f.name}
                    defaultChecked={Boolean(f.value)}
                    className="size-4 accent-royal-600"
                  />
                  {f.label}
                </label>
              ) : (
                <Field id={common.id} label={f.label} hint={f.hint} error={state.fields[f.name]}>
                  {f.type === "textarea" || f.type === "lines" ? (
                    <Textarea {...common} />
                  ) : f.type === "select" ? (
                    <Select {...common}>
                      {(!f.required || f.value == null) && (
                        <option value="">{f.emptyLabel ?? "Select…"}</option>
                      )}
                      {f.options.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input
                      {...common}
                      list={f.suggestions && `${common.id}-list`}
                      type={{ tags: "text", deadline: "date" }[f.type] ?? f.type ?? "text"}
                      min={f.min}
                      step={f.step}
                    />
                  )}
                  {f.suggestions && (
                    <datalist id={`${common.id}-list`}>
                      {f.suggestions.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  )}
                </Field>
              )}
            </div>
          );
        })}
      </div>
      {state.error && !fields.some((f) => state.fields[f.name]) && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="text-sm text-ok">
          {state.ok === "queued"
            ? "Saved on this device. It will be sent when you are connected again."
            : successMessage}
        </p>
      )}
      <Button type="submit" disabled={state.busy}>
        {state.busy ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
