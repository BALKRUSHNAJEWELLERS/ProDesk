"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { api, uploadFile } from "@/lib/api-client";
import { queueUpload } from "@/pwa/offline";
import { ACCEPT } from "@/lib/file-types";

/**
 * Pick a file, upload it privately (register -> PUT -> verify), then optionally call a follow-up endpoint
 * with { [fileIdKey]: <file id>, ...thenBody } (e.g. attach it to a document request). Refreshes on success.
 * With `queueLabel` a file picked without a connection is kept, encrypted, and sent later.
 */
export function UploadButton({
  label = "Upload",
  purpose = "document",
  start,
  thenEndpoint,
  thenMethod = "POST",
  thenBody,
  fileIdKey = "fileId",
  nameKey,
  accept = ACCEPT,
  queueLabel,
  workspaceId,
}) {
  const router = useRouter();
  const input = useRef(null);
  const [state, setState] = useState({ busy: false, error: null, queued: false });

  async function onPick(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setState({ busy: true, error: null, queued: false });
    try {
      const saved = await uploadFile(file, { purpose, start, workspaceId });
      if (thenEndpoint)
        await api(thenEndpoint, {
          method: thenMethod,
          body: { ...thenBody, [fileIdKey]: saved.id, ...(nameKey && { [nameKey]: file.name }) },
          workspaceId,
        });
      setState({ busy: false, error: null, queued: false });
      router.refresh();
    } catch (err) {
      try {
        if (err.status !== 0 || !queueLabel) throw err;
        await queueUpload(file, {
          label: `${queueLabel}: ${file.name}`,
          upload: { purpose, start, fileIdKey, nameKey },
          request: { path: thenEndpoint, method: thenMethod, body: thenBody, workspaceId },
        });
        setState({ busy: false, error: null, queued: true });
      } catch (e) {
        setState({ busy: false, error: e.message, queued: false });
      }
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <input
        ref={input}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={onPick}
        aria-label={label}
      />
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={state.busy}
        onClick={() => input.current?.click()}
      >
        <Upload className="size-3.5" aria-hidden />
        {state.busy ? "Uploading…" : label}
      </Button>
      {state.queued && (
        <span role="status" className="max-w-xs text-xs text-ok">
          Saved on this device. It will be sent when you are connected again.
        </span>
      )}
      {state.error && (
        <span role="alert" className="max-w-xs text-xs text-danger">
          {state.error}
        </span>
      )}
    </span>
  );
}
