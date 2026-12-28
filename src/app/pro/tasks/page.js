import { ListChecks } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Select } from "@/components/ui/Field";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { LinkTabs } from "@/components/dashboard/LinkTabs";
import { TaskCard } from "@/components/dashboard/TaskCard";
import { PRIORITIES, taskFields } from "@/components/dashboard/task-fields";
import { requirePro } from "@/server/page-session";
import { listTasks, taskCounts, taskFilter } from "@/server/modules/tasks";
import { clientOptions } from "@/server/modules/clients";
import { listAssignees } from "@/server/modules/workspaces";
import { can } from "@/server/policy";
import { now } from "@/lib/dates";

export const metadata = { title: "Tasks" };

const VIEWS = {
  open: ["Pending", { state: "open" }],
  mine: ["Assigned to me", { state: "open", assignee: "me" }],
  overdue: ["Overdue", { state: "overdue" }],
  waiting: ["Waiting on client", { status: "WAITING_ON_CLIENT" }],
  done: ["Completed", { status: "DONE" }],
};

export default async function Page({ searchParams }) {
  const [ctx, sp] = await Promise.all([requirePro(), searchParams]);
  const view = Object.hasOwn(VIEWS, sp.view ?? "") ? sp.view : "open";
  const parsed = taskFilter.safeParse({
    ...(sp.assignee && { assignee: sp.assignee }),
    ...(sp.priority && { priority: sp.priority }),
    ...VIEWS[view][1],
  });
  const cursor = /^[0-9a-f-]{36}$/.test(sp.cursor ?? "") ? sp.cursor : undefined;
  const f = parsed.success ? parsed.data : VIEWS[view][1];
  const [tasks, counts, clients, members] = await Promise.all([
    listTasks(ctx, f, { limit: 50, cursor }),
    taskCounts(ctx),
    clientOptions(ctx),
    listAssignees(ctx),
  ]);
  const canEdit = can(ctx.role, "tasks:write");
  const at = now();
  const keep = {
    view,
    ...(sp.priority && { priority: f.priority }),
    ...(sp.assignee && { assignee: f.assignee }),
  };
  return (
    <>
      <PageHeader title="Tasks" description="Work to do, deadlines and what is waiting on clients." />
      <LinkTabs
        label="Task views"
        active={view}
        items={Object.entries(VIEWS).map(([id, [label]]) => ({
          id,
          label,
          count: counts[id],
          href: id === "open" ? "/pro/tasks" : `/pro/tasks?view=${id}`,
        }))}
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <form className="flex flex-wrap gap-3">
            <input type="hidden" name="view" value={view} />
            {view !== "mine" && (
              <Select
                name="assignee"
                defaultValue={f.assignee ?? ""}
                aria-label="Assigned to"
                className="w-44!"
              >
                <option value="">Anyone</option>
                <option value="none">Unassigned</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </Select>
            )}
            <Select name="priority" defaultValue={f.priority ?? ""} aria-label="Priority" className="w-36!">
              <option value="">Any priority</option>
              {PRIORITIES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="secondary">
              Filter
            </Button>
          </form>
          <Card>
            {tasks.items.length ? (
              <ul className="divide-y divide-ink-100">
                {tasks.items.map((t) => (
                  <TaskCard
                    key={t.id}
                    task={t}
                    members={members}
                    clients={clients}
                    workspaceId={ctx.workspaceId}
                    canEdit={canEdit}
                    now={at}
                    showClient
                  />
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={ListChecks}
                title="No tasks here"
                text={
                  view === "open"
                    ? "Create a task, or start a workflow for a client."
                    : "Nothing in this view."
                }
              />
            )}
          </Card>
          {tasks.nextCursor && (
            <Button
              href={`?${new URLSearchParams({ ...keep, cursor: tasks.nextCursor })}`}
              variant="secondary"
            >
              Next page
            </Button>
          )}
        </div>
        {canEdit && (
          <Card className="self-start">
            <CardHeader title="New task" />
            <CardBody>
              <ApiForm
                endpoint="/api/tasks"
                workspaceId={ctx.workspaceId}
                submitLabel="Add task"
                successMessage="Task added"
                queueLabel="New task"
                resetOnSuccess
                fields={taskFields({ members, clients })}
              />
            </CardBody>
          </Card>
        )}
      </div>
    </>
  );
}
