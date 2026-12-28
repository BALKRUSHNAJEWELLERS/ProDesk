"use client";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Select } from "@/components/ui/Field";
import { DOCUMENT_CATEGORIES } from "@/lib/documents";
import { ACCEPT } from "@/lib/file-types";
import { queueUpload, sync } from "@/pwa/offline";

/** Keep a file for later and try at once, in case there is a connection after all. */
function useKeep() {
  const [error, setError] = useState(null);
  const keep = async (file, what) => {
    setError(null);
    try {
      await queueUpload(file, what);
      sync().catch(() => {});
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };
  return [keep, error];
}
const Problem = ({ children }) =>
  children ? (
    <p role="alert" className="text-xs text-danger">
      {children}
    </p>
  ) : null;

/** A client answers a document request; on phones the file dialog also offers the camera. */
export function RequestUpload({ request: r }) {
  const input = useRef(null);
  const [keep, error] = useKeep();
  const path = `/api/portal/document-requests/${r.id}`;
  return (
    <div className="space-y-1">
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        aria-label={`File for ${r.title}`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file)
            keep(file, {
              label: `${r.title}: ${file.name}`,
              upload: { purpose: "document", start: `${path}/upload` },
              request: { path: `${path}/fulfil`, method: "POST" },
            });
          e.target.value = "";
        }}
      />
      <Button type="button" size="sm" variant="secondary" onClick={() => input.current?.click()}>
        Add a file
      </Button>
      <Problem>{error}</Problem>
    </div>
  );
}

/** A professional keeps files for a client. They arrive private; sharing is decided online. */
export function DocumentAdder({ clients, workspaceId }) {
  const uid = useId();
  const [keep, error] = useKeep();
  async function onSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const body = { clientRecordId: d.get("client") || null, category: d.get("category") };
    let ok = true;
    for (const file of d.getAll("files").filter((f) => f.name))
      ok =
        (await keep(file, {
          label: `Upload: ${file.name}`,
          upload: { purpose: "document", nameKey: "name" },
          request: { path: "/api/documents", method: "POST", body, workspaceId },
        })) && ok;
    if (ok) form.reset();
  }
  return (
    <Card className="p-4">
      <form method="post" onSubmit={onSubmit} className="space-y-3">
        <Field id={`${uid}-f`} label="Add files" hint="Encrypted on this device until they can be sent.">
          <input
            id={`${uid}-f`}
            name="files"
            type="file"
            multiple
            required
            accept={ACCEPT}
            className="block w-full text-sm text-ink-700 file:mr-3 file:h-10 file:rounded-lg file:border file:border-solid file:border-ink-300 file:bg-white file:px-3 file:text-sm file:font-medium"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id={`${uid}-c`} label="Client">
            <Select id={`${uid}-c`} name="client">
              <option value="">Practice files</option>
              {clients.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`${uid}-g`} label="Category">
            <Select id={`${uid}-g`} name="category" defaultValue="OTHER">
              {DOCUMENT_CATEGORIES.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Button type="submit">Add</Button>
        <Problem>{error}</Problem>
      </form>
    </Card>
  );
}
