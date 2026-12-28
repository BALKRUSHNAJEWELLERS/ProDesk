import { UsersRound } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { ApiSelect } from "@/components/dashboard/ApiSelect";
import { ListCard } from "@/components/dashboard/ListCard";
import { requirePro } from "@/server/page-session";
import { listMembers } from "@/server/modules/workspaces";
import { can } from "@/server/policy";

export const metadata = { title: "Team" };

const ROLES = [
  ["MANAGER", "Manager"],
  ["STAFF", "Staff"],
  ["VIEWER", "Viewer"],
];
const ROLE_LABEL = { OWNER: "Owner", ...Object.fromEntries(ROLES) };

export default async function Page() {
  const ctx = await requirePro();
  if (!can(ctx.role, "members:read"))
    return (
      <Card>
        <EmptyState
          icon={UsersRound}
          title="Team"
          text="Only owners and managers of this practice can see the team list."
        />
      </Card>
    );
  const members = await listMembers(ctx);
  const canManage = can(ctx.role, "members:manage");
  const ws = ctx.workspaceId;
  return (
    <>
      <PageHeader title="Team" description="People who can work in this practice and be given tasks." />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <ListCard
          title={`Members (${members.length})`}
          rows={members}
          columns={[
            { key: "name", header: "Name" },
            { key: "email", header: "Email", render: (m) => <span className="break-all">{m.email}</span> },
            {
              key: "role",
              header: "Role",
              render: (m) =>
                canManage && m.role !== "OWNER" ? (
                  <ApiSelect
                    endpoint={`/api/workspaces/members/${m.id}`}
                    name="role"
                    value={m.role}
                    options={ROLES}
                    label={`Role of ${m.name}`}
                    workspaceId={ws}
                  />
                ) : (
                  ROLE_LABEL[m.role]
                ),
            },
            {
              key: "access",
              header: "Clients",
              render: (m) => (m.restrictToAssigned ? "Assigned only" : "All"),
            },
            {
              key: "act",
              header: "",
              render: (m) =>
                canManage && m.role !== "OWNER" ? (
                  <span className="flex flex-wrap justify-end gap-2">
                    <ApiButton
                      endpoint={`/api/workspaces/members/${m.id}`}
                      body={{ restrictToAssigned: !m.restrictToAssigned }}
                      label={m.restrictToAssigned ? "Allow all clients" : "Limit to assigned"}
                      workspaceId={ws}
                    />
                    <ApiButton
                      endpoint={`/api/workspaces/members/${m.id}`}
                      method="DELETE"
                      label="Remove"
                      confirm={`Remove ${m.name} from this practice? Their open tasks become unassigned.`}
                      workspaceId={ws}
                    />
                  </span>
                ) : null,
            },
          ]}
        />
        <div className="space-y-6">
          {canManage && (
            <Card>
              <CardHeader
                title="Add a member"
                description="They need their own verified professional account first."
              />
              <CardBody>
                <ApiForm
                  endpoint="/api/workspaces/members"
                  workspaceId={ws}
                  submitLabel="Add member"
                  successMessage="Member added"
                  resetOnSuccess
                  fields={[
                    { name: "email", label: "Their email", type: "email", required: true, wide: true },
                    {
                      name: "role",
                      label: "Role",
                      type: "select",
                      required: true,
                      value: "STAFF",
                      options: ROLES,
                      wide: true,
                    },
                    {
                      name: "restrictToAssigned",
                      label: "Limit to clients assigned to them",
                      type: "checkbox",
                      wide: true,
                    },
                  ]}
                />
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="What each role can do" />
            <CardBody>
              <dl className="space-y-3 text-sm">
                {[
                  ["Owner", "Everything, including the team."],
                  ["Manager", "Clients, tasks, services, templates and archiving."],
                  ["Staff", "Clients, documents, tasks and appointments."],
                  ["Viewer", "Can look, but not change anything."],
                ].map(([role, text]) => (
                  <div key={role}>
                    <dt className="font-medium text-navy-900">{role}</dt>
                    <dd className="text-ink-500">{text}</dd>
                  </div>
                ))}
              </dl>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
