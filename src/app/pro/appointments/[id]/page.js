import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarPlus, Video } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { Disclosure } from "@/components/dashboard/Disclosure";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { meetingFields } from "@/components/appointments/appointment-fields";
import { requirePro } from "@/server/page-session";
import { can } from "@/server/policy";
import { getAppointment } from "@/server/modules/appointments";
import { listAssignees } from "@/server/modules/workspaces";
import { istInput, now } from "@/lib/dates";
import { fmtDateTime, fmtTime, MODES } from "@/lib/format";

export const metadata = { title: "Appointment" };

export default async function Page({ params }) {
  const [ctx, { id }] = await Promise.all([requirePro(), params]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const a = await getAppointment(ctx, id).catch((e) => {
    if (e.status === 404) notFound(); // also for another practice's appointment
    throw e;
  });
  const members = (await listAssignees(ctx)).map((m) => [m.userId, m.name]);
  const canEdit = can(ctx.role, "appointments:write");
  const open = a.status === "SCHEDULED";
  const started = a.startsAt <= now();
  const api = { endpoint: `/api/appointments/${id}`, workspaceId: ctx.workspaceId };
  const facts = [
    ["When", `${fmtDateTime(a.startsAt)} to ${fmtTime(a.endsAt)}`],
    [
      "Client",
      a.clientRecordId ? (
        <Link key="c" href={`/pro/clients/${a.clientRecordId}`} className="text-royal-700 hover:underline">
          {a.clientName}
        </Link>
      ) : (
        "No client"
      ),
    ],
    ["With", a.assigneeName],
    ["Meet by", MODES[a.mode]],
    a.location && ["Place", a.location],
    a.notes && ["Internal notes", a.notes],
    a.cancelReason && ["Reason for cancelling", a.cancelReason],
  ].filter(Boolean);
  return (
    <>
      <PageHeader
        title={a.title}
        actions={
          <Button href="/pro/appointments" variant="secondary" size="sm">
            All appointments
          </Button>
        }
      />
      <div className="grid max-w-3xl grid-cols-1 gap-6">
        {open && a.proposedStartsAt && (
          <Card className="space-y-3 border-amber-300 bg-amber-50 p-5 text-sm">
            <p className="text-ink-900">
              <strong>{a.clientName}</strong> asks to move this to{" "}
              <strong>{fmtDateTime(a.proposedStartsAt)}</strong>. The current time stays booked until you
              accept.
            </p>
            {a.proposalNote && <p className="whitespace-pre-line text-ink-700">{a.proposalNote}</p>}
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <ApiButton
                  {...api}
                  endpoint={`${api.endpoint}/proposal`}
                  method="POST"
                  body={{ accept: true }}
                  label="Accept new time"
                  variant="primary"
                />
                <ApiButton
                  {...api}
                  endpoint={`${api.endpoint}/proposal`}
                  method="POST"
                  body={{ accept: false }}
                  label="Keep current time"
                />
              </div>
            )}
          </Card>
        )}
        <Card>
          <CardHeader title="Details" action={<StatusBadge status={a.status} />} />
          <CardBody className="space-y-5">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_1fr]">
              {facts.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-ink-500">{k}</dt>
                  <dd className="whitespace-pre-line [overflow-wrap:anywhere]">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2">
              {open && a.meetingLink && (
                <a
                  href={a.meetingLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-royal-600 px-3 text-sm font-medium text-white hover:bg-royal-700"
                >
                  <Video className="size-4" aria-hidden /> Join meeting
                </a>
              )}
              {open && (
                <a
                  href={`/api/appointments/${id}/calendar?ws=${ctx.workspaceId}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink-300 px-3 text-sm font-medium hover:bg-sky-100"
                >
                  <CalendarPlus className="size-4" aria-hidden /> Add to my calendar
                </a>
              )}
              {canEdit && open && started && (
                <>
                  <ApiButton
                    {...api}
                    body={{ status: "COMPLETED" }}
                    label="Mark complete"
                    variant="primary"
                  />
                  {a.clientRecordId && (
                    <ApiButton {...api} body={{ status: "NO_SHOW" }} label="Client missed it" />
                  )}
                </>
              )}
            </div>
          </CardBody>
        </Card>
        {canEdit && open && (
          <div className="space-y-3">
            {a.consultationId ? (
              <Card className="p-5 text-sm text-ink-700">
                This is a client&apos;s consultation, so a new time needs their agreement.{" "}
                <Link href="/pro/consultations" className="text-royal-700 hover:underline">
                  Suggest another time in Consultations
                </Link>
                .
              </Card>
            ) : (
              <Disclosure label="Move to another time">
                <ApiForm
                  {...api}
                  key={+a.startsAt}
                  method="PATCH"
                  submitLabel="Move appointment"
                  successMessage="Moved. Everyone involved has been told."
                  fields={[
                    {
                      name: "startsAt",
                      label: "New start",
                      type: "datetime-local",
                      required: true,
                      value: istInput(a.startsAt),
                      hint: "India Standard Time. The length stays the same.",
                    },
                  ]}
                />
              </Disclosure>
            )}
            <Disclosure label="Change details">
              <ApiForm
                {...api}
                method="PATCH"
                submitLabel="Save details"
                fields={[
                  { name: "title", label: "Title", required: true, wide: true, value: a.title },
                  ...(members.length > 1
                    ? [
                        {
                          name: "assigneeId",
                          label: "With",
                          type: "select",
                          required: true,
                          value: a.assigneeId,
                          options: members,
                        },
                      ]
                    : []),
                  ...meetingFields(a),
                  {
                    name: "notes",
                    label: "Internal notes (not shown to the client)",
                    type: "textarea",
                    nullable: true,
                    value: a.notes,
                  },
                ]}
              />
            </Disclosure>
            {!started && (
              <Disclosure label="Cancel appointment">
                <ApiForm
                  {...api}
                  method="PATCH"
                  extra={{ status: "CANCELLED" }}
                  submitLabel="Cancel appointment"
                  successMessage="Cancelled"
                  fields={[
                    {
                      name: "cancelReason",
                      label: "Reason (optional, the client sees this)",
                      type: "textarea",
                    },
                  ]}
                />
              </Disclosure>
            )}
          </div>
        )}
      </div>
    </>
  );
}
