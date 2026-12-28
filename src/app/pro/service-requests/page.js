import { ClipboardList, Send } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requirePro } from "@/server/page-session";
import { listBoard, listWorkspaceOffers } from "@/server/modules/service-requests";
import { isInformational } from "@/config/site";
import { fmtDate, formatFee } from "@/lib/format";

export const metadata = { title: "Service requests" };

function Facts({ r }) {
  const facts = [
    r.service,
    r.city,
    r.budgetMax != null && `Budget ${formatFee(r.budgetMax, { prefix: "up to " })}`,
    r.neededBy && `Needed by ${fmtDate(r.neededBy)}`,
    `Posted ${fmtDate(r.createdAt)}`,
  ].filter(Boolean);
  return <p className="text-sm text-ink-500">{facts.join(" · ")}</p>;
}

function offerFields(offer) {
  return [
    {
      name: "message",
      label: "How you can help",
      type: "textarea",
      required: true,
      value: offer?.message,
      hint: "Your approach, what is included and how long it takes.",
    },
    {
      name: "fee",
      label: "Your fee (₹, optional)",
      type: "number",
      min: 0,
      step: 100,
      nullable: true,
      value: offer?.fee,
    },
  ];
}

export default async function Page() {
  const ctx = await requirePro();
  const [board, offers] = await Promise.all([
    listBoard(ctx, { limit: 50 }),
    listWorkspaceOffers(ctx, { limit: 50 }),
  ]);
  const informational = isInformational(ctx.workspaceProfile.profession);
  return (
    <>
      <PageHeader
        title="Service requests"
        description="Requirements posted by clients looking for your profession. You see who the client is once they choose you."
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-label="Open requests" className="space-y-4">
          <h3 className="text-lg">Open requests</h3>
          {board.items.map((r) => {
            const pending = r.myOffer?.status === "PENDING";
            return (
              <Card key={r.id} className="space-y-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <h4 className="font-sans text-base font-semibold">{r.title}</h4>
                  {pending && <StatusBadge status="RESPONDED" />}
                </div>
                <Facts r={r} />
                <p className="whitespace-pre-line break-words text-sm text-ink-700">{r.description}</p>
                <details className="rounded-lg border border-ink-200">
                  <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-royal-700">
                    {pending ? "Change your response" : "Accept this request"}
                  </summary>
                  <div className="border-t border-ink-100 p-4">
                    <ApiForm
                      endpoint={`/api/workspace/service-requests/${r.id}/offer`}
                      method="PUT"
                      workspaceId={ctx.workspaceId}
                      submitLabel={pending ? "Update response" : "Send to client"}
                      successMessage="Sent. The client will choose from the responses they receive."
                      fields={offerFields(pending ? r.myOffer : null)}
                    />
                  </div>
                </details>
                {pending && (
                  <ApiButton
                    endpoint={`/api/workspace/service-requests/${r.id}/offer`}
                    method="DELETE"
                    label="Withdraw response"
                    confirm="Withdraw your response?"
                    workspaceId={ctx.workspaceId}
                  />
                )}
              </Card>
            );
          })}
          {!board.items.length && (
            <Card>
              <EmptyState
                icon={ClipboardList}
                title={board.eligible ? "No open requests" : "Not available yet"}
                text={
                  board.eligible
                    ? "New requests for your profession appear here."
                    : informational
                      ? "Professional-conduct rules restrict advocates and lawyers from responding to open requests. Clients can contact you from your profile."
                      : "Open requests are shown once your profile is verified and listed in the directory."
                }
                action={
                  !board.eligible && !informational ? (
                    <Button href="/pro/settings">Go to settings</Button>
                  ) : null
                }
              />
            </Card>
          )}
        </section>
        <section aria-label="Your responses" className="space-y-4">
          <h3 className="text-lg">Your responses</h3>
          {offers.items.map((o) => (
            <Card key={o.id}>
              <CardHeader
                title={o.request.title}
                description={o.fee != null ? formatFee(o.fee, { prefix: "Your fee " }) : "No fee stated"}
                action={
                  <StatusBadge
                    status={
                      o.status === "CHOSEN"
                        ? o.request.status
                        : o.status === "PENDING"
                          ? "WAITING_FOR_CLIENT"
                          : o.status
                    }
                  />
                }
              />
              <CardBody className="space-y-3">
                <p className="whitespace-pre-line break-words text-sm text-ink-700">{o.message}</p>
                {o.client && (
                  <p className="rounded-lg bg-sky-50 p-3 text-sm text-navy-900">
                    Client: <strong>{o.client.name}</strong>, {o.client.email}
                    {o.client.phone && `, ${o.client.phone}`}
                  </p>
                )}
                {o.status === "CHOSEN" && o.request.status === "IN_PROGRESS" && (
                  <div className="flex flex-wrap gap-2">
                    <ApiButton
                      endpoint={`/api/workspace/service-requests/${o.request.id}`}
                      body={{ action: "COMPLETE" }}
                      label="Mark complete"
                      variant="primary"
                      confirm="Mark this work as complete?"
                      workspaceId={ctx.workspaceId}
                    />
                    <Button href="/pro/tasks" size="sm" variant="secondary">
                      Open task
                    </Button>
                    <Button href="/pro/messages" size="sm" variant="secondary">
                      Message client
                    </Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
          {!offers.items.length && (
            <Card>
              <EmptyState
                icon={Send}
                title="No responses yet"
                text="Requests you accept are tracked here, including the ones clients choose you for."
              />
            </Card>
          )}
        </section>
      </div>
    </>
  );
}
