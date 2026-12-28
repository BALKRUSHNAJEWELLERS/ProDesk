"use client";
import { useState } from "react";
import { api } from "@/lib/api-client";

/** Masked PAN with an audited "Show". The full value lives only in this component's memory. */
export function PanReveal({ masked, endpoint, workspaceId, canReveal }) {
  const [state, setState] = useState({ pan: null, error: null, busy: false });
  async function show() {
    setState({ pan: null, error: null, busy: true });
    try {
      const { pan } = await api(endpoint, { method: "POST", workspaceId });
      setState({ pan, error: null, busy: false });
    } catch (e) {
      setState({ pan: null, error: e.message, busy: false });
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-mono">{state.pan ?? masked}</span>
      {canReveal && (
        <button
          type="button"
          disabled={state.busy}
          onClick={() => (state.pan ? setState({ pan: null, error: null, busy: false }) : show())}
          className="text-xs font-medium text-royal-700 hover:underline"
        >
          {state.busy ? "Loading…" : state.pan ? "Hide" : "Show"}
        </button>
      )}
      {state.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
    </span>
  );
}
