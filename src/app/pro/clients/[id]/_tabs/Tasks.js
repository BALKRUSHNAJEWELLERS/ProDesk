import { ListChecks } from "lucide-react";
import { EmptyState, Progress } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { TaskCard } from "@/components/dashboard/TaskCard";
import { taskFields } from "@/components/dashboard/task-fields";
import { listTasks } from "@/server/modules/tasks";
import { listTemplates, listWorkflows } from "@/server/modules/workflows";
import { listAssignees } from "@/server/modules/workspaces";
import { can } from "@/server/policy";
import { now } from "@/lib/dates";
import { fmtDate } from "@/lib/format";

export async function TasksTab({ ctx, client }) {
  const f = { clientRecordId: client.id };
  const [open, done, workflows, templates, members] = await Promise.all([
    listTasks(ctx, { ...f, state: "open" }, { limit: 200 }),
    listTasks(ctx, { ...f, status: "DONE" }, { limit: 20 }),
    listWorkflows(ctx, client.id),
    listTemplates(ctx),
    listAssignees(ctx),
  ]);
  const at = now();
  const canEdit = can(ctx.role, "tasks:write");
  const shared = { members, workspaceId: ctx.workspaceId, canEdit, now: at };
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        {workflows.map((w) => (
          <Card key={w.id}>
            <CardHeader
              title={w.name}
              description={`Started ${fmtDate(w.createdAt)}. ${w.done} of ${w.total} steps done.`}
            />
            <CardBody className="space-y-4">
              <Progress value={w.total ? Math.round((w.done / w.total) * 100) : 0} />
              <ol className="space-y-2 text-sm">
                {w.steps.map((s, i) => (
                  <li key={s.id} className="flex items-start justify-between gap-3">
                    <span className={s.finished ? "text-ink-500 line-through" : "text-ink-900"}>
                      {i + 1}. {s.kind === "DOCUMENT_REQUEST" ? `Request: ${s.title}` : s.title}
                    </span>
                    <StatusBadge status={s.state ?? s.status} />
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        ))}
        <Card>
          <CardHeader title={`Open tasks (${open.items.length})`} />
          {open.items.length ? (
            <ul className="divide-y divide-ink-100">
              {open.items.map((t) => (
                <TaskCard key={t.id} task={t} {...shared} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={ListChecks} title="Nothing to do" text="Add a task or start a workflow." />
          )}
        </Card>
        {done.items.length > 0 && (
          <Card>
            <CardHeader title="Recently completed" />
            <ul className="divide-y divide-ink-100">
              {done.items.map((t) => (
                <TaskCard key={t.id} task={t} {...shared} />
              ))}
            </ul>
          </Card>
        )}
      </div>
      {canEdit && (
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Start a workflow"
              description="Creates every task and document request in it."
            />
            <CardBody>
              {templates.length ? (
                <ApiForm
                  endpoint="/api/tasks/from-template"
                  workspaceId={ctx.workspaceId}
                  submitLabel="Start"
                  successMessage="Workflow started"
                  resetOnSuccess
                  extra={{ clientRecordId: client.id }}
                  fields={[
                    {
                      name: "templateId",
                      label: "Template",
                      type: "select",
                      required: true,
                      wide: true,
                      options: templates.map((t) => [t.id, t.name]),
                    },
                    {
                      name: "assigneeId",
                      label: "Assign tasks to",
                      type: "select",
                      emptyLabel: "Nobody yet",
                      wide: true,
                      options: members.map((m) => [m.userId, m.name]),
                    },
                    { name: "startDate", label: "Start date", type: "date", hint: "Today if empty" },
                  ]}
                />
              ) : (
                <p className="text-sm text-ink-500">
                  No templates yet. Add one under Workflow templates, for example GST registration.
                </p>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="New task" />
            <CardBody>
              <ApiForm
                endpoint="/api/tasks"
                workspaceId={ctx.workspaceId}
                submitLabel="Add task"
                successMessage="Task added"
                queueLabel="New task"
                resetOnSuccess
                extra={{ clientRecordId: client.id }}
                fields={taskFields({ members })}
              />
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
