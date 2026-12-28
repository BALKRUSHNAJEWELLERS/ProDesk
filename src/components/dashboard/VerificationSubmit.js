"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Field, Input } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { api, uploadFile } from "@/lib/api-client";

/** Submit registration details plus 1-5 supporting documents for admin review. */
export function VerificationSubmit({ workspaceId, registrationBody, registrationNumber, resubmit }) {
  const router = useRouter();
  const [state, setState] = useState({ busy: false, error: null, fields: {} });

  async function onSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const files = d.getAll("files").filter((f) => f.size > 0);
    if (!files.length || files.length > 5) {
      setState({ busy: false, error: null, fields: { files: "Attach between 1 and 5 documents" } });
      return;
    }
    setState({ busy: true, error: null, fields: {} });
    try {
      const ids = [];
      for (const f of files) ids.push((await uploadFile(f, { purpose: "verification", workspaceId })).id);
      await api("/api/professionals/me/verification", {
        method: "POST",
        workspaceId,
        body: {
          registrationBody: d.get("registrationBody"),
          registrationNumber: d.get("registrationNumber"),
          fileIds: ids,
        },
      });
      setState({ busy: false, error: null, fields: {} });
      router.refresh();
    } catch (err) {
      setState({ busy: false, error: err.message, fields: err.fields ?? {} });
    }
  }

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="v-body"
          label="Registration body"
          hint="e.g. ICAI, ICSI, Bar Council"
          error={state.fields.registrationBody}
        >
          <Input id="v-body" name="registrationBody" defaultValue={registrationBody ?? ""} required />
        </Field>
        <Field id="v-num" label="Registration number" error={state.fields.registrationNumber}>
          <Input id="v-num" name="registrationNumber" defaultValue={registrationNumber ?? ""} required />
        </Field>
      </div>
      <Field
        id="v-files"
        label="Supporting documents"
        hint="Certificate of practice or registration, ID. PDF or image, up to 5 files."
        error={state.fields.files ?? state.fields.fileIds}
      >
        <input
          id="v-files"
          name="files"
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          className="block w-full text-sm"
        />
      </Field>
      {state.error && !Object.keys(state.fields).length && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={state.busy}>
        {state.busy ? "Uploading…" : resubmit ? "Resubmit for verification" : "Submit for verification"}
      </Button>
    </form>
  );
}
