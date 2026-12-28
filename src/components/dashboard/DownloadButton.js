"use client";
import { useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api-client";
import { desktop, useDesktop } from "@/lib/desktop";

/**
 * Fetches a 60-second signed URL from `endpoint` (returns { url }) and opens it. The Windows app has no tabs, so
 * there it saves the file, and the "open in a new tab" variant (`preview`) is left out.
 */
export function DownloadButton({ endpoint, label = "Download", preview, workspaceId }) {
  const inApp = useDesktop();
  const [state, setState] = useState({ busy: false, error: null });
  async function go() {
    setState({ busy: true, error: null });
    try {
      const { url } = await api(endpoint, { workspaceId });
      if (desktop()) await desktop().download(url);
      else window.open(url, "_blank", "noopener");
      setState({ busy: false, error: null });
    } catch (e) {
      setState({ busy: false, error: e.message });
    }
  }
  if (inApp && preview) return null;
  const Icon = preview ? ExternalLink : Download;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button type="button" size="sm" variant="secondary" onClick={go} disabled={state.busy}>
        <Icon className="size-3.5" aria-hidden />
        {state.busy ? "Preparing…" : label}
      </Button>
      {state.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
    </span>
  );
}
