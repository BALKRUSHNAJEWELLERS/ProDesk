"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { api } from "@/lib/api-client";
import { endOfDay } from "@/lib/dates";
import { REQUEST_TITLES, categoryLabel } from "@/lib/documents";

/**
 * Ask a client for several documents at once. `missing` (category ids) marks what is not on file yet;
 * without a fixed `clientRecordId` the person picks from `clients` ([[id, name]]).
 */
export function RequestDocumentsForm({ workspaceId, clientRecordId, clients, missing }) {
  const router = useRouter();
  const uid = useId();
  const [state, setState] = useState({ busy: false, error: null, sent: 0 });

  async function onSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const description = data.get("description").trim() || undefined;
    const other = data
      .get("other")
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean);
    const items = [
      ...data.getAll("category").map((category) => ({ category, title: REQUEST_TITLES[category] })),
      ...other.map((title) => ({ category: "OTHER", title })),
    ].map((i) => ({ ...i, description }));
    const client = clientRecordId ?? data.get("client");
    if (!client) return setState({ busy: false, error: "Choose a client.", sent: 0 });
    if (!items.length) return setState({ busy: false, error: "Choose at least one document.", sent: 0 });
    const due = data.get("due");
    setState({ busy: true, error: null, sent: 0 });
    try {
      await api("/api/document-requests/batch", {
        method: "POST",
        body: { clientRecordId: client, items, dueAt: due ? endOfDay(due).toISOString() : undefined },
        workspaceId,
      });
      form.reset();
      setState({ busy: false, error: null, sent: items.length });
      router.refresh();
    } catch (err) {
      setState({ busy: false, error: err.details?.[0]?.message ?? err.message, sent: 0 });
    }
  }

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
      {!clientRecordId && (
        <Field id={`${uid}-client`} label="Client">
          <Select id={`${uid}-client`} name="client" defaultValue="">
            <option value="">Select…</option>
            {clients.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <fieldset className="space-y-2 text-sm">
        <legend className="mb-1.5 font-medium text-ink-900">Documents</legend>
        {Object.keys(REQUEST_TITLES).map((c) => (
          <label key={c} className="flex items-center gap-2">
            <input type="checkbox" name="category" value={c} className="size-4 accent-royal-600" />
            <span className="flex-1">{categoryLabel(c)}</span>
            {missing && (
              <span className={`text-xs ${missing.includes(c) ? "text-warn" : "text-ink-500"}`}>
                {missing.includes(c) ? "Missing" : "On file or requested"}
              </span>
            )}
          </label>
        ))}
      </fieldset>
      <Field id={`${uid}-other`} label="Anything else" hint="One document per line">
        <Textarea id={`${uid}-other`} name="other" />
      </Field>
      <Field id={`${uid}-description`} label="Instructions" hint="Shown to the client with each document">
        <Input id={`${uid}-description`} name="description" maxLength={1000} />
      </Field>
      <Field id={`${uid}-due`} label="Needed by">
        <Input id={`${uid}-due`} name="due" type="date" />
      </Field>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      {state.sent > 0 && (
        <p role="status" className="text-sm text-ok">
          {state.sent === 1 ? "1 document requested" : `${state.sent} documents requested`}
        </p>
      )}
      <Button type="submit" disabled={state.busy}>
        {state.busy ? "Sending…" : "Send request"}
      </Button>
    </form>
  );
}
