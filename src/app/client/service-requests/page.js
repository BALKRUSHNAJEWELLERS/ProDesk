import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireClient } from "@/server/page-session";
import { listOwnRequests } from "@/server/modules/service-requests";
import { listServices } from "@/server/modules/catalogue";
import { professions } from "@/config/site";
import { fmtDate, formatFee, professionLabel } from "@/lib/format";

export const metadata = { title: "Service requests" };

function Offer({ o, request }) {
  const p = o.professional;
  return (
    <li className="space-y-2 rounded-lg border border-ink-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/professionals/${p.slug}`} className="font-medium text-royal-700 hover:underline">
            {p.name}
          </Link>
          <p className="text-xs text-ink-500">
            {[
              professionLabel(p.profession),
              p.city,
              p.experienceYears != null && `${p.experienceYears} years experience`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <span className="text-sm font-medium text-navy-900">
          {o.fee != null ? formatFee(o.fee, { prefix: "" }) : "Fee to be discussed"}
        </span>
      </div>
      <p className="whitespace-pre-line break-words text-sm text-ink-700">{o.message}</p>
      {o.status === "CHOSEN" && <StatusBadge status="CHOSEN" />}
      {request.status === "OPEN" && o.status === "PENDING" && (
        <ApiButton
          endpoint={`/api/service-requests/${request.id}`}
          body={{ action: "CHOOSE", offerId: o.id }}
          label={`Choose ${p.name}`}
          variant="primary"
          confirm={`Choose ${p.name}? They will receive your name, email and phone number, and the other responses will be closed.`}
        />
      )}
    </li>
  );
}

export default async function Page() {
  const { user } = await requireClient();
  const [{ items }, services] = await Promise.all([listOwnRequests({ user }, { limit: 50 }), listServices()]);
  return (
    <>
      <PageHeader
        title="Service requests"
        description="Describe what you need. Verified professionals respond with their terms and you choose one."
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="order-2 space-y-4 xl:order-1">
          {items.map((r) => (
            <Card key={r.id}>
              <CardHeader
                title={r.title}
                description={[
                  professionLabel(r.profession),
                  r.service,
                  r.city,
                  r.budgetMax != null && formatFee(r.budgetMax, { prefix: "up to " }),
                  r.neededBy && `needed by ${fmtDate(r.neededBy)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                action={<StatusBadge status={r.status} />}
              />
              <CardBody className="space-y-4">
                <p className="whitespace-pre-line break-words text-sm text-ink-700">{r.description}</p>
                {r.offers.length > 0 ? (
                  <div>
                    <h4 className="mb-2 font-sans text-sm font-semibold">
                      {r.offers.length} {r.offers.length === 1 ? "response" : "responses"}
                    </h4>
                    <ul className="space-y-3">
                      {r.offers.map((o) => (
                        <Offer key={o.id} o={o} request={r} />
                      ))}
                    </ul>
                  </div>
                ) : (
                  r.status === "OPEN" && (
                    <p className="text-sm text-ink-500">Waiting for professionals to respond.</p>
                  )
                )}
                <div className="flex flex-wrap gap-2">
                  {r.status === "IN_PROGRESS" && (
                    <>
                      <ApiButton
                        endpoint={`/api/service-requests/${r.id}`}
                        body={{ action: "COMPLETE" }}
                        label="Mark complete"
                        variant="primary"
                        confirm="Mark this work as complete?"
                      />
                      <Button href="/client/messages" size="sm" variant="secondary">
                        Messages
                      </Button>
                    </>
                  )}
                  {(r.status === "OPEN" || r.status === "IN_PROGRESS") && (
                    <ApiButton
                      endpoint={`/api/service-requests/${r.id}`}
                      body={{ action: "CANCEL" }}
                      label="Cancel request"
                      confirm="Cancel this request?"
                    />
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
          {!items.length && (
            <Card>
              <EmptyState
                icon={ClipboardList}
                title="No service requests"
                text="Post your first requirement with the form."
              />
            </Card>
          )}
        </div>
        <Card className="order-1 self-start xl:order-2">
          <CardHeader
            title="Post a requirement"
            description="Do not include phone numbers or account details. Your contact details are shared only with the professional you choose."
          />
          <CardBody>
            <ApiForm
              endpoint="/api/service-requests"
              submitLabel="Post request"
              successMessage="Posted. You will be notified when professionals respond."
              resetOnSuccess
              fields={[
                {
                  name: "title",
                  label: "Title",
                  required: true,
                  wide: true,
                  placeholder: "e.g. GST registration for a new shop",
                },
                {
                  name: "description",
                  label: "What do you need?",
                  type: "textarea",
                  required: true,
                  placeholder: "Your business, what has to be done and any deadline",
                },
                {
                  name: "profession",
                  label: "Professional needed",
                  type: "select",
                  required: true,
                  wide: true,
                  options: professions.filter((p) => !p.informational).map((p) => [p.id, p.label]),
                  hint: "For an advocate or lawyer, contact them from their profile instead.",
                },
                {
                  name: "serviceSlug",
                  label: "Service (optional)",
                  type: "select",
                  emptyLabel: "Not sure",
                  wide: true,
                  options: services
                    .filter((s) => s.category.listingMode !== "INFORMATIONAL")
                    .map((s) => [s.slug, s.name]),
                },
                { name: "city", label: "City (optional)" },
                { name: "budgetMax", label: "Budget up to (₹)", type: "number", min: 1, step: 100 },
                { name: "neededBy", label: "Needed by", type: "date" },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
