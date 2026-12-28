"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api-client";

/** One-click API action (PATCH/DELETE/POST) with optional confirm; refreshes page data on success. */
export function ApiButton({
  endpoint,
  method = "PATCH",
  body,
  label,
  variant = "secondary",
  size = "sm",
  confirm,
  redirectTo,
  workspaceId,
}) {
  const router = useRouter();
  const [state, setState] = useState({ busy: false, error: null });
  async function run() {
    if (confirm && !window.confirm(confirm)) return;
    setState({ busy: true, error: null });
    try {
      await api(endpoint, { method, body, workspaceId });
      setState({ busy: false, error: null });
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch (e) {
      setState({ busy: false, error: e.message });
    }
  }
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button type="button" variant={variant} size={size} onClick={run} disabled={state.busy}>
        {state.busy ? "Working…" : label}
      </Button>
      {state.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
    </span>
  );
}
