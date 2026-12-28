import { ShieldCheck, ShieldAlert, ShieldQuestion } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { VerificationSubmit } from "./VerificationSubmit";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { fmtDate } from "@/lib/format";

const COPY = {
  NOT_SUBMITTED: [
    "Submit your registration details and documents to get verified. Only verified professionals can be listed.",
    ShieldQuestion,
  ],
  PENDING: ["Your documents are in the queue. We will review them shortly.", ShieldQuestion],
  UNDER_REVIEW: ["An administrator is reviewing your documents now.", ShieldQuestion],
  MORE_INFO_REQUESTED: ["We need more information. Read the note, then resubmit.", ShieldAlert],
  REJECTED: [
    "Verification was not approved. Read the note, then resubmit if you can address it.",
    ShieldAlert,
  ],
  APPROVED: [
    "You are verified. You can choose to publish your profile in the directory from Settings.",
    ShieldCheck,
  ],
};

/** Slim banner for the overview page; hidden once verified. */
export function VerificationBanner({ status, note }) {
  if (status === "APPROVED") return null;
  const [text, Icon] = COPY[status];
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-card border border-amber-200 bg-amber-50 p-4 text-sm">
      <Icon className="size-5 text-warn" aria-hidden />
      <StatusBadge status={status} />
      <span className="flex-1">
        {text}
        {note && <span className="block text-ink-700">Note: {note}</span>}
      </span>
      <a href="/pro/settings#verification" className="font-medium text-royal-700 hover:underline">
        Open verification
      </a>
    </div>
  );
}

/** Full verification card for Settings: status, history note and the submit form when allowed. */
export function VerificationPanel({ verification, profile, workspaceId }) {
  const status = verification?.status ?? "NOT_SUBMITTED";
  const canSubmit = ["NOT_SUBMITTED", "MORE_INFO_REQUESTED", "REJECTED"].includes(status);
  return (
    <Card id="verification">
      <CardHeader
        title="Professional verification"
        action={<StatusBadge status={status} />}
        description={COPY[status][0]}
      />
      <CardBody className="space-y-4">
        {verification && (
          <p className="text-sm text-ink-500">
            Submitted {fmtDate(verification.submittedAt)}
            {verification.decidedAt && ` · decided ${fmtDate(verification.decidedAt)}`}
          </p>
        )}
        {verification?.decisionNote && (
          <p className="rounded-lg bg-sky-50 p-3 text-sm">
            <strong>Reviewer note:</strong> {verification.decisionNote}
          </p>
        )}
        {canSubmit && (
          <VerificationSubmit
            workspaceId={workspaceId}
            registrationBody={profile.registrationBody}
            registrationNumber={profile.registrationNumber}
            resubmit={status !== "NOT_SUBMITTED"}
          />
        )}
      </CardBody>
    </Card>
  );
}
