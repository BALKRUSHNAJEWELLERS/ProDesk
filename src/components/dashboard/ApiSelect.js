"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/Field";
import { sendOrQueue } from "@/pwa/offline";

/**
 * A dropdown that saves as soon as it changes: sends { [name]: value } and refreshes the page data. With
 * `queueLabel` a change made without a connection is kept and sent later.
 */
export function ApiSelect({
  endpoint,
  method = "PATCH",
  name,
  value,
  options,
  label,
  workspaceId,
  redirectTo,
  queueLabel,
  className = "",
}) {
  const router = useRouter();
  const [state, setState] = useState({ busy: false, error: null, queued: null });
  const shown = state.queued?.from === value ? state.queued.to : value; // until the page has the new value
  async function change(e) {
    const to = e.target.value || null;
    setState((s) => ({ ...s, busy: true, error: null }));
    try {
      const { queued } = await sendOrQueue(
        { path: endpoint, method, body: { [name]: to }, workspaceId },
        queueLabel && { label: queueLabel, queuedBody: { expectStatus: shown } },
      );
      if (queued) return setState({ busy: false, error: null, queued: { from: value, to } });
      setState({ busy: false, error: null, queued: null });
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch (err) {
      setState((s) => ({ ...s, busy: false, error: err.message })); // `value` is unchanged, so the old choice shows again
    }
  }
  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <Select value={shown ?? ""} onChange={change} disabled={state.busy} aria-label={label}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </Select>
      {shown !== value && <span className="text-xs text-ink-500">Waiting to be sent</span>}
      {state.error && (
        <span role="alert" className="max-w-xs text-xs text-danger">
          {state.error}
        </span>
      )}
    </span>
  );
}
