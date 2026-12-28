import { Briefcase } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { ApiSelect } from "@/components/dashboard/ApiSelect";
import { Disclosure } from "@/components/dashboard/Disclosure";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requirePro } from "@/server/page-session";
import { listOfferings, listServices } from "@/server/modules/catalogue";
import { listTemplates } from "@/server/modules/workflows";
import { can } from "@/server/policy";
import { formatFee } from "@/lib/format";
import { isInformational } from "@/config/site";

export const metadata = { title: "Services" };

const STATUS = [
  ["ACTIVE", "Active"],
  ["PAUSED", "Paused"],
  ["ARCHIVED", "Archived"],
];

function details({ o, templates, informational }) {
  return [
    {
      name: "description",
      label: "Short description",
      type: "textarea",
      nullable: true,
      value: o?.description,
    },
    {
      name: "priceFrom",
      label: "Standard fee (₹)",
      type: "number",
      min: 0,
      nullable: true,
      value: o?.priceFrom,
      hint: informational
        ? "For your own records. Never shown on advocate and lawyer profiles."
        : "Shown on your profile as “from”, if the service is listed",
      wide: true,
    },
    {
      name: "deliverables",
      label: "Deliverables",
      type: "lines",
      hint: "One per line. Copied to each client you assign this to.",
      value: o?.deliverables?.join("\n"),
    },
    {
      name: "templateId",
      label: "Workflow",
      type: "select",
      emptyLabel: "None",
      nullable: true,
      wide: true,
      options: templates.map((t) => [t.id, t.name]),
      value: o?.templateId,
      hint: "Can start automatically when you assign the service",
    },
  ];
}

export default async function Page() {
  const ctx = await requirePro();
  const [offerings, catalogue, templates] = await Promise.all([
    listOfferings(ctx),
    listServices(),
    listTemplates(ctx),
  ]);
  const taken = new Set(offerings.map((o) => o.serviceId));
  const options = catalogue
    .filter((s) => !taken.has(s.id))
    .map((s) => [s.id, `${s.name} (${s.category.name})`]);
  const informational = isInformational(ctx.workspaceProfile?.profession);
  const canEdit = can(ctx.role, "services:write");
  const ws = ctx.workspaceId;
  const extra = { templates, informational };
  return (
    <>
      <PageHeader
        title="Services"
        description="What you offer: fees, deliverables and the workflow behind each service."
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-4">
          {!offerings.length && (
            <Card>
              <EmptyState
                icon={Briefcase}
                title="No services yet"
                text="Add the services you provide, then assign them to clients."
              />
            </Card>
          )}
          {offerings.map((o) => {
            const endpoint = `/api/workspace/services/${o.id}`;
            const listable = o.serviceId && o.status === "ACTIVE";
            return (
              <Card key={o.id}>
                <CardHeader
                  title={o.title}
                  description={[
                    formatFee(o.priceFrom, { prefix: "Standard fee " }) ?? "No standard fee",
                    `${o.activeClients} active ${o.activeClients === 1 ? "client" : "clients"}`,
                    o.template && `Workflow: ${o.template.name}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  action={
                    canEdit ? (
                      <ApiSelect
                        endpoint={endpoint}
                        name="status"
                        value={o.status}
                        options={STATUS}
                        label={`Status of ${o.title}`}
                        workspaceId={ws}
                      />
                    ) : (
                      <StatusBadge status={o.status} />
                    )
                  }
                />
                <CardBody className="space-y-4">
                  <Badge tone={o.isListed ? "success" : "neutral"}>
                    {o.isListed
                      ? "On public profile"
                      : o.serviceId
                        ? "Not on public profile"
                        : "Private service"}
                  </Badge>
                  {o.description && (
                    <p className="whitespace-pre-line break-words text-sm text-ink-700">{o.description}</p>
                  )}
                  {o.deliverables.length > 0 && (
                    <ul className="list-disc space-y-1 pl-5 text-sm text-ink-700">
                      {o.deliverables.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  )}
                  {canEdit && (
                    <>
                      <Disclosure label="Edit service">
                        <ApiForm
                          key={String(o.updatedAt ?? JSON.stringify(o))}
                          endpoint={endpoint}
                          method="PATCH"
                          workspaceId={ws}
                          submitLabel="Save service"
                          fields={[
                            ...(o.serviceId
                              ? []
                              : [{ name: "name", label: "Name", required: true, wide: true, value: o.name }]),
                            ...details({ o, ...extra }),
                          ]}
                        />
                      </Disclosure>
                      <div className="flex flex-wrap gap-2">
                        {listable && (
                          <ApiButton
                            endpoint={endpoint}
                            body={{ isListed: !o.isListed }}
                            label={o.isListed ? "Hide from profile" : "Show on profile"}
                            workspaceId={ws}
                          />
                        )}
                        <ApiButton
                          endpoint={endpoint}
                          method="DELETE"
                          label="Remove"
                          confirm="Remove this service? Work already assigned to clients is kept."
                          workspaceId={ws}
                        />
                      </div>
                    </>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
        {canEdit && (
          <div className="space-y-6">
            <Card>
              <CardHeader title="Add from the catalogue" description="Can be shown on your public profile." />
              <CardBody>
                {options.length ? (
                  <ApiForm
                    endpoint="/api/workspace/services"
                    workspaceId={ws}
                    submitLabel="Add service"
                    successMessage="Service added"
                    resetOnSuccess
                    fields={[
                      {
                        name: "serviceId",
                        label: "Service",
                        type: "select",
                        options,
                        required: true,
                        wide: true,
                      },
                      ...details(extra),
                    ]}
                  />
                ) : (
                  <p className="text-sm text-ink-500">You offer every service in the catalogue.</p>
                )}
              </CardBody>
            </Card>
            <Card>
              <CardHeader
                title="Add your own service"
                description="For your practice only, not listed publicly."
              />
              <CardBody>
                <ApiForm
                  endpoint="/api/workspace/services"
                  workspaceId={ws}
                  submitLabel="Add own service"
                  successMessage="Service added"
                  resetOnSuccess
                  fields={[{ name: "name", label: "Name", required: true, wide: true }, ...details(extra)]}
                />
              </CardBody>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
