"use client";
import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { api, uploadFile } from "@/lib/api-client";
import { queueUpload } from "@/pwa/offline";
import { DOCUMENT_CATEGORIES } from "@/lib/documents";
import { ACCEPT } from "@/lib/file-types";

/**
 * Upload one or more files as documents with the same category and folder. Either `clientRecordId` is
 * fixed, or the person picks from `clients` ([[id, name]]); `allowInternal` adds "Practice files".
 */
export function DocumentUploadForm({
  workspaceId,
  clientRecordId,
  clients,
  allowInternal,
  folders = [],
  canShare,
}) {
  const router = useRouter();
  const uid = useId();
  const form = useRef(null);
  const [client, setClient] = useState(clientRecordId ?? "");
  const [state, setState] = useState({ progress: null, saved: 0, kept: 0, problems: [] });
  const picking = !clientRecordId && clients;
  const forClient = Boolean(clientRecordId || client);

  async function onSubmit(e) {
    e.preventDefault();
    const data = new FormData(form.current);
    const files = data.getAll("files").filter((f) => f.name);
    const problems = [];
    if (!files.length) problems.push("Choose at least one file.");
    if (picking && !allowInternal && !client) problems.push("Choose a client.");
    if (problems.length) return setState({ progress: null, saved: 0, kept: 0, problems });
    const body = {
      clientRecordId: clientRecordId || client || null,
      category: data.get("category"),
      folder: data.get("folder") || null,
      sharedWithClient: forClient && data.get("shared") === "on",
      needsReview: forClient && data.get("review") === "on",
    };
    let saved = 0;
    let kept = 0;
    for (const [i, file] of files.entries()) {
      setState({ progress: `Uploading ${i + 1} of ${files.length}…`, saved, kept, problems: [] });
      try {
        const { id } = await uploadFile(file, { purpose: "document", workspaceId });
        await api("/api/documents", {
          method: "POST",
          body: { ...body, name: file.name.slice(0, 200), fileId: id },
          workspaceId,
        });
        saved += 1;
      } catch (err) {
        try {
          if (err.status !== 0) throw err;
          await queueUpload(file, {
            label: `Upload: ${file.name}`,
            upload: { purpose: "document", nameKey: "name" },
            request: { path: "/api/documents", method: "POST", body, workspaceId },
          });
          kept += 1;
        } catch (e) {
          problems.push(`${file.name}: ${e.message}`);
        }
      }
    }
    setState({ progress: null, saved, kept, problems });
    if (saved || kept) {
      form.current?.reset();
      setClient(clientRecordId ?? "");
    }
    if (saved) router.refresh();
  }

  return (
    <form method="post" ref={form} onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field id={`${uid}-files`} label="Files" hint="PDF, images, Word, Excel, CSV or TXT. Up to 25 MB each.">
        <input
          id={`${uid}-files`}
          name="files"
          type="file"
          multiple
          accept={ACCEPT}
          className="block w-full text-sm text-ink-700 file:mr-3 file:h-9 file:rounded-lg file:border file:border-solid file:border-ink-300 file:bg-white file:px-3 file:text-sm file:font-medium file:text-navy-900 hover:file:bg-sky-100"
        />
      </Field>
      {picking && (
        <Field id={`${uid}-client`} label="Client">
          <Select id={`${uid}-client`} value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="">{allowInternal ? "None: practice files" : "Select…"}</option>
            {clients.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field id={`${uid}-category`} label="Category">
        <Select id={`${uid}-category`} name="category" defaultValue="OTHER">
          {DOCUMENT_CATEGORIES.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${uid}-folder`} label="Folder" hint="Optional, for example FY 2026-27">
        <Input id={`${uid}-folder`} name="folder" maxLength={120} list={`${uid}-folders`} />
      </Field>
      <datalist id={`${uid}-folders`}>
        {folders.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
      {forClient && (
        <div className="space-y-2 text-sm">
          {canShare && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="shared" className="size-4 accent-royal-600" />
              Share with the client
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" name="review" className="size-4 accent-royal-600" />
            Needs review (received from the client)
          </label>
        </div>
      )}
      {state.problems.length > 0 && (
        <ul role="alert" className="space-y-1 text-sm break-words text-danger">
          {state.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <p role="status" className="text-sm text-ok empty:hidden">
        {state.progress ??
          [
            state.saved && `${state.saved} ${state.saved === 1 ? "file" : "files"} added.`,
            state.kept && `${state.kept} saved on this device, to be sent when you are connected again.`,
          ]
            .filter(Boolean)
            .join(" ")}
      </p>
      <Button type="submit" disabled={Boolean(state.progress)}>
        {state.progress ? "Uploading…" : "Upload"}
      </Button>
    </form>
  );
}
