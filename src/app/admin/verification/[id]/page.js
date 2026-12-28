import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Facts } from "@/components/ui/Facts";
import { DecisionForm } from "@/components/dashboard/DecisionForm";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { FilePreview } from "@/components/documents/FilePreview";
import { requireAdmin } from "@/server/page-session";
import { getVerification } from "@/server/modules/admin";
import { fmtBytes, fmtDate, fmtDateTime, formatLocation, professionLabel } from "@/lib/format";
import { isUuid } from "@/lib/list-params";

export const metadata = { title: "Verification" };

const same = (a, b) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

function Warning({ children }) {
  return <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">{children}</p>;
}

export default async function Page({ params }) {
  await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const s = await getVerification(id).catch((e) => {
    if (e.status === 404) notFound();
    throw e;
  });
  const p = s.profile;
  const claimed = [p.registrationBody, p.registrationNumber].filter(Boolean).join(" · ");
  const differs = p.registrationNumber && !same(p.registrationNumber, s.registrationNumber);
  const edited = p.qualifications.join("|") !== s.qualifications.join("|");
  const open = s.status === "PENDING" || s.status === "UNDER_REVIEW";
  return (
    <>
      <PageHeader
        title={p.user.name}
        description={`${professionLabel(p.profession)} · submitted ${fmtDateTime(s.submittedAt)}`}
        actions={
          <>
            <Button href={`/admin/professionals/${p.id}`} variant="secondary" size="sm">
              Profile
            </Button>
            <Button href="/admin/verification" variant="secondary" size="sm">
              Queue
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Registration details" action={<StatusBadge status={s.status} />} />
            <CardBody className="space-y-4">
              <Facts
                items={[
                  ["Registration body", s.registrationBody],
                  ["Registration number", s.registrationNumber],
                  ["Given at sign-up", claimed],
                  ["Place", formatLocation(p)],
                ]}
              />
              {differs && (
                <Warning>The number differs from the one given at sign-up ({p.registrationNumber}).</Warning>
              )}
              {s.sameNumber.length > 0 && (
                <Warning>
                  The same registration number was also submitted by{" "}
                  {s.sameNumber.map((o, i) => (
                    <span key={o.id}>
                      {i > 0 && ", "}
                      <Link
                        href={`/admin/verification/${o.id}`}
                        className="font-medium text-royal-700 hover:underline"
                      >
                        {o.profile.user.name}
                      </Link>{" "}
                      ({o.registrationBody})
                    </span>
                  ))}
                  .
                </Warning>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Qualifications" />
            <CardBody className="space-y-4">
              <Facts
                items={[
                  ["When submitted", s.qualifications.join(", ")],
                  ["Experience", p.experienceYears != null ? `${p.experienceYears} years` : null],
                ]}
              />
              {edited && (
                <Warning>
                  Changed on the profile since: {p.qualifications.join(", ") || "now empty"}. Only what was
                  submitted has been reviewed.
                </Warning>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader
              title={`Documents (${s.documents.length})`}
              description="Private. Every time you open one is recorded in the audit log."
            />
            <ul className="divide-y divide-ink-100">
              {s.documents.map((d) => (
                <li key={d.fileId} className="space-y-3 p-5">
                  <p className="break-words text-sm">
                    <span className="font-medium">{d.label}</span>{" "}
                    <span className="text-ink-500">{fmtBytes(d.file.sizeBytes)}</span>
                  </p>
                  <FilePreview
                    endpoint={`/api/admin/verifications/${s.id}/files/${d.fileId}`}
                    mimeType={d.file.mimeType}
                    filename={d.label}
                  />
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="space-y-6 self-start">
          <Card>
            <CardHeader title={open ? "Decision" : "Outcome"} />
            <CardBody className="space-y-4">
              {s.decidedAt && (
                <div className="space-y-2 text-sm">
                  <p>
                    <StatusBadge status={s.status} /> {fmtDateTime(s.decidedAt)}
                    {s.reviewer && ` by ${s.reviewer}`}
                  </p>
                  {s.decisionNote && <p className="rounded-lg bg-sky-50 p-3">{s.decisionNote}</p>}
                </div>
              )}
              {!open && s.status !== "APPROVED" && s.isLatest && (
                <p className="text-sm text-ink-500">
                  The professional can read the note and submit again. That creates a new submission here.
                </p>
              )}
              {(open || s.status === "APPROVED") && (
                <DecisionForm key={s.status} id={s.id} status={s.status} />
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Contact" />
            <CardBody>
              <Facts
                className=""
                items={[
                  ["Email", p.user.email],
                  ["Phone", p.user.phone],
                  ["Joined", fmtDate(p.user.createdAt)],
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Other submissions" />
            <CardBody>
              {s.history.length ? (
                <ul className="space-y-4 text-sm">
                  {s.history.map((h) => (
                    <li key={h.id} className="space-y-1">
                      <p className="flex items-center justify-between gap-2">
                        <Link
                          href={`/admin/verification/${h.id}`}
                          className="font-medium text-royal-700 hover:underline"
                        >
                          {fmtDate(h.submittedAt)}
                        </Link>
                        <StatusBadge status={h.status} />
                      </p>
                      <p className="text-ink-500">
                        {h.registrationBody} · {h.registrationNumber}
                      </p>
                      {h.decisionNote && <p>{h.decisionNote}</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-500">This is the only one.</p>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
