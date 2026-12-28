"use client";
import { useState } from "react";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { DownloadButton } from "@/components/dashboard/DownloadButton";
import { api } from "@/lib/api-client";
import { canPreview } from "@/lib/file-types";

/**
 * Shows a private file in the page. Nothing is loaded until someone asks, because every look is logged.
 * `endpoint` is a file link endpoint: it gives a 60-second address, with ?preview=1 for showing in place.
 */
export function FilePreview({ endpoint, version, mimeType, filename, workspaceId }) {
  const [state, setState] = useState({ url: null, busy: false, error: null });
  const link = (preview) =>
    `${endpoint}?${new URLSearchParams({ ...(version && { version }), ...(preview && { preview: "1" }) })}`;
  const previewable = canPreview(mimeType);

  async function show() {
    setState({ url: null, busy: true, error: null });
    try {
      const { url } = await api(link(true), { workspaceId });
      setState({ url, busy: false, error: null });
    } catch (e) {
      setState({ url: null, busy: false, error: e.message });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {previewable && !state.url && (
          <Button type="button" size="sm" onClick={show} disabled={state.busy}>
            <Eye className="size-3.5" aria-hidden />
            {state.busy ? "Opening…" : "Show preview"}
          </Button>
        )}
        {previewable && (
          <DownloadButton endpoint={link(true)} label="Open in new tab" preview workspaceId={workspaceId} />
        )}
        <DownloadButton endpoint={link(false)} workspaceId={workspaceId} />
      </div>
      {!previewable && (
        <p className="text-sm text-ink-500">This file type has no preview. Download it to open it.</p>
      )}
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      {state.url &&
        (mimeType.startsWith("image/") ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private 60-second link must not pass through the image optimiser
          <img
            src={state.url}
            alt={`Preview of ${filename}`}
            referrerPolicy="no-referrer"
            className="mx-auto max-h-[75vh] max-w-full rounded-lg border border-ink-200"
          />
        ) : (
          <iframe
            src={state.url}
            title={`Preview of ${filename}`}
            referrerPolicy="no-referrer"
            // Browsers refuse to run their PDF viewer in a sandbox; plain text needs no abilities at all
            {...(mimeType === "text/plain" && { sandbox: "" })}
            className="h-[75vh] w-full rounded-lg border border-ink-200 bg-white"
          />
        ))}
    </div>
  );
}
