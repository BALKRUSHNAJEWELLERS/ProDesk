"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import { api } from "@/lib/api-client";

const CHECKS = [
  ["QUALIFICATIONS", "Qualifications match the certificates"],
  ["REGISTRATION", "Registration number checked against the body's public register"],
  ["DOCUMENTS", "Documents are readable, genuine-looking and in this person's name"],
];

/** Admin decision on one verification submission. Approving needs every check; everything else needs a note. */
export function DecisionForm({ id, status }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [checks, setChecks] = useState([]);
  const [state, setState] = useState({ busy: null, error: null });
  const open = status === "PENDING" || status === "UNDER_REVIEW";

  async function decide(decision, question) {
    if (question && !window.confirm(question)) return;
    setState({ busy: decision, error: null });
    try {
      await api(`/api/admin/verifications/${id}`, {
        method: "PATCH",
        body: { decision, note: note.trim() || undefined, checks },
      });
      setNote("");
      setState({ busy: null, error: null });
      router.refresh();
    } catch (e) {
      setState({ busy: null, error: e.fields?.note ?? e.fields?.checks ?? e.fields?.id ?? e.message });
    }
  }
  const b = (decision, label, variant = "secondary", question) => (
    <Button
      type="button"
      size="sm"
      variant={variant}
      disabled={Boolean(state.busy)}
      onClick={() => decide(decision, question)}
    >
      {state.busy === decision ? "Saving…" : label}
    </Button>
  );
  return (
    <div className="space-y-4">
      {open && (
        <fieldset className="space-y-2 text-sm">
          <legend className="mb-1 font-medium">Before approving, confirm each of these</legend>
          {CHECKS.map(([key, label]) => (
            <label key={key} className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={checks.includes(key)}
                onChange={(e) =>
                  setChecks((c) => (e.target.checked ? [...c, key] : c.filter((x) => x !== key)))
                }
                className="mt-0.5 size-4 accent-royal-600"
              />
              {label}
            </label>
          ))}
        </fieldset>
      )}
      <Textarea
        aria-label="Note to the professional"
        placeholder={
          open
            ? "Note to the professional (required to reject or to ask for more information)"
            : "Why is the verification withdrawn? The professional sees this."
        }
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={1000}
      />
      <div className="flex flex-wrap gap-2">
        {status === "PENDING" && b("START_REVIEW", "Start review")}
        {open && b("APPROVE", "Approve", "primary")}
        {open && b("REQUEST_INFO", "Request information")}
        {open && b("REJECT", "Reject", "danger")}
        {status === "APPROVED" &&
          b(
            "REVOKE",
            "Withdraw verification",
            "danger",
            "Withdraw this verification? The profile leaves the public directory at once.",
          )}
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </div>
  );
}
