import Link from "next/link";
import { Repeat } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { recurrenceLabel } from "@/lib/recurrence";
import { fmtDate } from "@/lib/format";
import { ApiButton } from "./ApiButton";
import { ApiForm } from "./ApiForm";
import { ApiSelect } from "./ApiSelect";
import { Disclosure } from "./Disclosure";
import { StatusBadge } from "./StatusBadge";
import { TickList } from "./TickList";
import { TASK_STATUS, taskFields } from "./task-fields";

/** One task with everything that can be done to it. `showClient` adds the client link. */
export function TaskCard({ task: t, members, clients, workspaceId, canEdit, now, showClient }) {
  const done = t.status === "DONE";
  const overdue = !done && t.dueAt && new Date(t.dueAt) < now;
  const endpoint = `/api/tasks/${t.id}`;
  // An archived client is not in the list; keep it selectable so saving cannot unlink it
  const choices =
    clients && t.clientRecordId && !clients.some(([id]) => id === t.clientRecordId)
      ? [...clients, [t.clientRecordId, t.clientName]]
      : clients;
  return (
    <li className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <p className={`font-medium ${done ? "text-ink-500 line-through" : "text-navy-900"}`}>{t.title}</p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-500">
            {showClient && t.clientName && (
              <Link
                href={`/pro/clients/${t.clientRecordId}?tab=tasks`}
                className="text-royal-700 hover:underline"
              >
                {t.clientName}
              </Link>
            )}
            <span className={overdue ? "font-medium text-danger" : ""}>
              {done
                ? `Completed ${fmtDate(t.completedAt)}`
                : t.dueAt
                  ? `${overdue ? "Overdue: " : "Due "}${fmtDate(t.dueAt)}`
                  : "No deadline"}
            </span>
            <span>{t.assigneeName ?? "Unassigned"}</span>
            {t.workflowName && <span>{t.workflowName}</span>}
            {t.recurrence && (
              <span className="inline-flex items-center gap-1">
                <Repeat className="size-3.5" aria-hidden /> {recurrenceLabel(t.recurrence)}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={t.priority} />
          {t.clientVisible && <Badge tone="info">Client can see</Badge>}
          {canEdit ? (
            <ApiSelect
              endpoint={endpoint}
              name="status"
              value={t.status}
              options={TASK_STATUS}
              label={`Status of ${t.title}`}
              queueLabel={`Status: ${t.title}`}
              workspaceId={workspaceId}
            />
          ) : (
            <StatusBadge status={t.status} />
          )}
        </div>
      </div>
      {t.description && (
        <p className="whitespace-pre-line break-words text-sm text-ink-700">{t.description}</p>
      )}
      {t.checklist?.length > 0 && (
        <TickList
          items={t.checklist}
          endpoint={`${endpoint}/checklist`}
          workspaceId={workspaceId}
          disabled={!canEdit || done}
          queueLabel={`Checklist: ${t.title}`}
        />
      )}
      {canEdit && (
        <Disclosure label="Edit task">
          <ApiForm
            key={String(t.updatedAt)}
            endpoint={endpoint}
            method="PATCH"
            workspaceId={workspaceId}
            submitLabel="Save task"
            fields={taskFields({ task: t, members, clients: t.workflowId ? null : choices })}
          />
          <div className="mt-4 border-t border-ink-100 pt-4">
            <ApiButton
              endpoint={endpoint}
              method="DELETE"
              label="Delete task"
              confirm={
                t.recurrence && !done
                  ? "Delete this task? It will also stop repeating."
                  : "Delete this task? This cannot be undone."
              }
              workspaceId={workspaceId}
            />
          </div>
        </Disclosure>
      )}
    </li>
  );
}
