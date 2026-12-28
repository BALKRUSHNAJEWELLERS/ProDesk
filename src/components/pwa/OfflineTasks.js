"use client";
import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { TASK_STATUS, PRIORITIES } from "@/components/dashboard/task-fields";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Field";
import { endOfDay } from "@/lib/dates";
import { fmtDate } from "@/lib/format";
import { sendOrQueue, sync } from "@/pwa/offline";

/** Tasks that can be prepared and updated without a connection. */
export function OfflineTasks({ data }) {
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  /** Send or keep one change; true when it worked. */
  async function act(request, later) {
    setError(null);
    try {
      const { queued } = await sendOrQueue({ ...request, workspaceId: data.workspaceId }, later);
      if (!queued) await sync(); // renews the list on this page
      return true;
    } catch (e) {
      setError(Object.values(e.fields ?? {})[0] ?? e.message);
      return false;
    }
  }
  return (
    <div className="space-y-4">
      {data.can.tasks &&
        (adding ? (
          <NewTask clients={data.clients} act={act} close={() => setAdding(false)} />
        ) : (
          <Button type="button" onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden /> New task
          </Button>
        ))}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {data.tasks.length ? (
        <Card>
          <ul className="divide-y divide-ink-100">
            {data.tasks.map((t) => (
              <Task key={t.id} task={t} act={act} canEdit={data.can.tasks} />
            ))}
          </ul>
        </Card>
      ) : (
        <Card className="p-8 text-center text-sm text-ink-500">No open tasks were saved.</Card>
      )}
    </div>
  );
}

function Task({ task: t, act, canEdit }) {
  const path = `/api/tasks/${t.id}`;
  return (
    <li className="space-y-2 px-4 py-3 text-sm">
      <p
        className={`font-medium [overflow-wrap:anywhere] ${t.status === "DONE" ? "text-ink-500 line-through" : "text-navy-900"}`}
      >
        {t.title}
      </p>
      <p className="text-ink-500">
        {[t.clientName, t.dueAt ? `due ${fmtDate(t.dueAt)}` : "no deadline", t.assigneeName]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {t.checklist.map((i, index) => (
        <label key={index} className="flex items-center gap-2 py-1">
          <input
            type="checkbox"
            checked={i.done}
            disabled={!canEdit || t.status === "DONE"}
            onChange={(e) =>
              act(
                { path: `${path}/checklist`, method: "PATCH", body: { index, done: e.target.checked } },
                { label: `Checklist: ${t.title}`, queuedBody: { title: i.title } },
              )
            }
            className="size-5 shrink-0 accent-royal-600"
          />
          {i.title}
        </label>
      ))}
      <Select
        value={t.status}
        disabled={!canEdit}
        aria-label={`Status of ${t.title}`}
        className="w-52!"
        onChange={(e) =>
          act(
            { path, method: "PATCH", body: { status: e.target.value } },
            { label: `Status: ${t.title}`, queuedBody: { expectStatus: t.status } },
          )
        }
      >
        {TASK_STATUS.map(([v, l]) => (
          <option key={v} value={v} disabled={v === "DONE" && t.checklist.some((i) => !i.done)}>
            {l}
          </option>
        ))}
      </Select>
      {t.pending && <p className="text-xs text-warn">Waiting to be sent</p>}
    </li>
  );
}

function NewTask({ clients, act, close }) {
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => crypto.randomUUID()); // the same if the form is sent again
  async function onSubmit(e) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const title = d.get("title").trim();
    setBusy(true);
    const ok = await act(
      {
        path: "/api/tasks",
        method: "POST",
        body: {
          id,
          title,
          clientRecordId: d.get("client") || null,
          priority: d.get("priority"),
          dueAt: d.get("due") ? endOfDay(d.get("due")).toISOString() : null,
          checklist: d
            .get("checklist")
            .split(",")
            .map((i) => i.trim())
            .filter(Boolean),
        },
      },
      { label: `New task: ${title.slice(0, 80)}` },
    );
    setBusy(false);
    if (ok) close();
  }
  return (
    <Card className="p-4">
      <form method="post" onSubmit={onSubmit} className="space-y-4">
        <Field id={`${uid}-t`} label="Task">
          <Input id={`${uid}-t`} name="title" required minLength={2} maxLength={200} />
        </Field>
        <Field id={`${uid}-c`} label="Client">
          <Select id={`${uid}-c`} name="client">
            <option value="">No client (internal)</option>
            {clients.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id={`${uid}-d`} label="Deadline">
            <Input id={`${uid}-d`} name="due" type="date" />
          </Field>
          <Field id={`${uid}-p`} label="Priority">
            <Select id={`${uid}-p`} name="priority" defaultValue="MEDIUM">
              {PRIORITIES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field id={`${uid}-l`} label="Checklist" hint="Optional, separated by commas">
          <Input id={`${uid}-l`} name="checklist" />
        </Field>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Add task"}
          </Button>
          <Button type="button" variant="ghost" onClick={close}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
