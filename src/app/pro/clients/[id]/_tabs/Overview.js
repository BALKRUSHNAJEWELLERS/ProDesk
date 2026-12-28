import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { Disclosure } from "@/components/dashboard/Disclosure";
import { PanReveal } from "@/components/dashboard/PanReveal";
import { clientFields } from "@/components/dashboard/client-fields";
import { listAssignees } from "@/server/modules/workspaces";
import { can } from "@/server/policy";
import { fmtDate } from "@/lib/format";

export async function OverviewTab({ ctx, client: c }) {
  const members = await listAssignees(ctx);
  const names = Object.fromEntries(members.map((m) => [m.userId, m.name]));
  const assigned = c.assignments.map((a) => a.userId);
  const canEdit = can(ctx.role, "clients:write");
  const canAssign = can(ctx.role, "clients:assign");
  const free = members.filter((m) => !assigned.includes(m.userId));
  const endpoint = `/api/clients/${c.id}`;
  const ws = ctx.workspaceId;
  const facts = [
    ["Contact person", c.contactPerson],
    ["Phone", c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>],
    ["Email", c.email && <a href={`mailto:${c.email}`}>{c.email}</a>],
    ["Business name", c.businessName],
    ["Business type", c.type],
    [
      "PAN",
      c.panMasked && (
        <PanReveal masked={c.panMasked} endpoint={`${endpoint}/pan`} workspaceId={ws} canReveal={canEdit} />
      ),
    ],
    ["GSTIN", c.gstin && <span className="font-mono">{c.gstin}</span>],
    ["Address", c.address && <span className="whitespace-pre-line">{c.address}</span>],
    ["Client since", fmtDate(c.createdAt)],
    ["Online account", c.clientUserId ? "Linked" : "Not linked. Requests and updates are not sent online."],
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Active services" value={c.counts.activeServices} />
        <StatCard label="Open tasks" value={c.counts.openTasks} />
        <StatCard
          label="Documents awaited"
          value={c.counts.openRequests}
          tone={c.counts.openRequests ? "warning" : "info"}
        />
        <StatCard label="Documents" value={c.counts.documents} />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader title="Details" />
          <CardBody className="space-y-5">
            <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-ink-500">{label}</dt>
                  <dd className="break-words text-ink-900 [&_a]:text-royal-700">{value || "Not added"}</dd>
                </div>
              ))}
            </dl>
            {c.tags.length > 0 && (
              <p className="flex flex-wrap gap-2">
                {c.tags.map((t) => (
                  <Link key={t} href={`/pro/clients?tag=${encodeURIComponent(t)}`}>
                    <Badge tone="info">{t}</Badge>
                  </Link>
                ))}
              </p>
            )}
            {c.notes && <p className="whitespace-pre-line break-words text-sm text-ink-700">{c.notes}</p>}
            {canEdit && (
              <Disclosure label="Edit details">
                <ApiForm
                  key={String(c.updatedAt)}
                  endpoint={endpoint}
                  method="PATCH"
                  workspaceId={ws}
                  submitLabel="Save details"
                  fields={clientFields(c)}
                />
                {c.panMasked && (
                  <div className="mt-4">
                    <ApiButton
                      endpoint={endpoint}
                      body={{ pan: null }}
                      label="Remove PAN"
                      confirm="Remove the saved PAN?"
                      workspaceId={ws}
                    />
                  </div>
                )}
              </Disclosure>
            )}
          </CardBody>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Team"
              description="Members limited to assigned clients need to be listed here."
            />
            <CardBody className="space-y-4">
              {assigned.length ? (
                <ul className="space-y-2 text-sm">
                  {assigned.map((u) => (
                    <li key={u} className="flex items-center justify-between gap-2">
                      {names[u] ?? "Former member"}
                      {canAssign && (
                        <ApiButton
                          endpoint={`${endpoint}/assignments/${u}`}
                          method="DELETE"
                          label="Remove"
                          workspaceId={ws}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-500">Nobody is assigned.</p>
              )}
              {canAssign && free.length > 0 && (
                <ApiForm
                  key={assigned.join()}
                  endpoint={`${endpoint}/assignments`}
                  workspaceId={ws}
                  submitLabel="Assign"
                  successMessage="Assigned"
                  fields={[
                    {
                      name: "userId",
                      label: "Add a member",
                      type: "select",
                      required: true,
                      wide: true,
                      options: free.map((m) => [m.userId, m.name]),
                    },
                  ]}
                />
              )}
            </CardBody>
          </Card>
          {can(ctx.role, "clients:delete") && (
            <Card>
              <CardBody className="space-y-3 text-sm text-ink-700">
                <p>
                  {c.status === "ACTIVE"
                    ? "Archiving hides the client from your list and stops repeating tasks. Nothing is deleted."
                    : "This client is archived."}
                </p>
                <ApiButton
                  endpoint={endpoint}
                  body={{ status: c.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE" }}
                  label={c.status === "ACTIVE" ? "Archive client" : "Restore client"}
                  confirm={c.status === "ACTIVE" ? "Archive this client?" : undefined}
                  workspaceId={ws}
                />
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
