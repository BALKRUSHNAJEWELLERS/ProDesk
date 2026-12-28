import { Briefcase } from "lucide-react";
import { EmptyState } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { ApiSelect } from "@/components/dashboard/ApiSelect";
import { Disclosure } from "@/components/dashboard/Disclosure";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { TickList } from "@/components/dashboard/TickList";
import { listEngagements } from "@/server/modules/engagements";
import { listOfferings } from "@/server/modules/catalogue";
import { can } from "@/server/policy";
import { istDate } from "@/lib/dates";
import { fmtDate, formatFee } from "@/lib/format";

const STATUS = [
  ["NOT_STARTED", "Not started"],
  ["IN_PROGRESS", "In progress"],
  ["ON_HOLD", "On hold"],
  ["COMPLETED", "Completed"],
  ["CANCELLED", "Cancelled"],
];

export async function ServicesTab({ ctx, client }) {
  const [items, offerings] = await Promise.all([
    listEngagements(ctx, client.id),
    listOfferings(ctx, { status: "ACTIVE" }),
  ]);
  const ws = ctx.workspaceId;
  const canEdit = can(ctx.role, "clients:write");
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4">
        {!items.length && (
          <Card>
            <EmptyState
              icon={Briefcase}
              title="No services assigned"
              text="Assign one of your services to track its fee, deliverables and progress."
            />
          </Card>
        )}
        {items.map((s) => {
          const endpoint = `/api/client-services/${s.id}`;
          const closed = s.status === "COMPLETED" || s.status === "CANCELLED";
          const openTasks = s.tasks.filter((t) => t.status !== "DONE").length;
          const facts = [
            formatFee(s.fee, { prefix: "Fee " }) ?? "Fee not set",
            s.completedAt
              ? `Completed ${fmtDate(s.completedAt)}`
              : s.dueAt
                ? `Due ${fmtDate(s.dueAt)}`
                : "No deadline",
            s.tasks.length > 0 && `${openTasks} of ${s.tasks.length} tasks open`,
          ].filter(Boolean);
          return (
            <Card key={s.id}>
              <CardHeader
                title={s.name}
                description={facts.join(" · ")}
                action={
                  canEdit ? (
                    <ApiSelect
                      endpoint={endpoint}
                      name="status"
                      value={s.status}
                      options={STATUS}
                      label={`Status of ${s.name}`}
                      workspaceId={ws}
                    />
                  ) : (
                    <StatusBadge status={s.status} />
                  )
                }
              />
              <CardBody className="space-y-4">
                {s.deliverables?.length ? (
                  <TickList
                    label="Deliverables"
                    items={s.deliverables}
                    endpoint={`${endpoint}/deliverables`}
                    workspaceId={ws}
                    disabled={!canEdit || closed}
                  />
                ) : (
                  <p className="text-sm text-ink-500">No deliverables listed.</p>
                )}
                {canEdit && (
                  <Disclosure label="Edit fee, deadline and deliverables">
                    <ApiForm
                      key={String(s.updatedAt)}
                      endpoint={endpoint}
                      method="PATCH"
                      workspaceId={ws}
                      fields={[
                        { name: "name", label: "Service", required: true, wide: true, value: s.name },
                        {
                          name: "fee",
                          label: "Agreed fee (₹)",
                          type: "number",
                          min: 0,
                          nullable: true,
                          value: s.fee,
                        },
                        {
                          name: "dueAt",
                          label: "Deadline",
                          type: "deadline",
                          nullable: true,
                          value: istDate(s.dueAt),
                        },
                        {
                          name: "deliverables",
                          label: "Deliverables",
                          type: "lines",
                          hint: "One per line",
                          value: s.deliverables?.map((d) => d.title).join("\n"),
                        },
                      ]}
                    />
                  </Disclosure>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
      {canEdit && (
        <Card className="self-start">
          <CardHeader title="Assign a service" />
          <CardBody>
            {offerings.length ? (
              <ApiForm
                endpoint={`/api/clients/${client.id}/services`}
                workspaceId={ws}
                submitLabel="Assign"
                successMessage="Service assigned"
                resetOnSuccess
                fields={[
                  {
                    name: "offeringId",
                    label: "Service",
                    type: "select",
                    required: true,
                    wide: true,
                    options: offerings.map((o) => [
                      o.id,
                      o.priceFrom == null
                        ? o.title
                        : `${o.title} (${formatFee(o.priceFrom, { prefix: "" })})`,
                    ]),
                  },
                  {
                    name: "fee",
                    label: "Agreed fee (₹)",
                    type: "number",
                    min: 0,
                    hint: "Your standard fee if empty",
                  },
                  { name: "dueAt", label: "Deadline", type: "deadline" },
                  {
                    name: "startWorkflow",
                    label: "Start the service's workflow, if it has one",
                    type: "checkbox",
                    value: true,
                    wide: true,
                  },
                ]}
              />
            ) : (
              <p className="text-sm text-ink-500">Add your services first, under Services in the menu.</p>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
