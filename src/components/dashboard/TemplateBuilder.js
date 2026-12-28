"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { api } from "@/lib/api-client";
import { DOCUMENT_CATEGORIES } from "@/lib/documents";
import { PRIORITIES } from "./task-fields";

let nextKey = 0;
const blank = (kind) => ({ kind, title: "", offsetDays: 0, priority: "MEDIUM" });
const toRow = (s) => ({ ...blank("TASK"), ...s, lines: (s.checklist ?? []).join("\n"), key: nextKey++ });
const iconButton =
  "grid size-9 place-items-center rounded-lg text-ink-500 hover:bg-sky-50 hover:text-navy-900 disabled:opacity-30";

function toStep({
  kind,
  category,
  title,
  description,
  offsetDays,
  priority,
  lines,
  clientVisible,
  notifyClient,
}) {
  const base = { kind, title, description: description || undefined, offsetDays: Number(offsetDays) || 0 };
  if (kind === "DOCUMENT_REQUEST") return { ...base, category: category ?? "OTHER" };
  const checklist = lines
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return { ...base, priority, checklist, clientVisible: !!clientVisible, notifyClient: !!notifyClient };
}

/** Create a workflow template, or edit `template`. */
export function TemplateBuilder({ template, workspaceId }) {
  const router = useRouter();
  const uid = useId();
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [rows, setRows] = useState(() => (template?.items ?? [blank("TASK")]).map(toRow));
  const [state, setState] = useState({ busy: false, error: null, fields: {} });

  const set = (i, patch) => setRows((r) => r.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  const move = (i, by) =>
    setRows((r) => {
      const next = [...r];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });

  async function save(e) {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {} });
    try {
      await api(template ? `/api/task-templates/${template.id}` : "/api/task-templates", {
        method: template ? "PATCH" : "POST",
        body: { name, description: description || null, items: rows.map(toStep) },
        workspaceId,
      });
      router.push("/pro/templates");
      router.refresh();
    } catch (err) {
      setState({ busy: false, error: err.message, fields: err.fields });
    }
  }

  return (
    <form method="post" onSubmit={save} noValidate className="max-w-3xl space-y-6">
      <Card>
        <CardBody className="space-y-4">
          <Field id={`${uid}-name`} label="Template name" error={state.fields.name}>
            <Input id={`${uid}-name`} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id={`${uid}-desc`} label="Description" error={state.fields.description}>
            <Input
              id={`${uid}-desc`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="When do you use it?"
            />
          </Field>
        </CardBody>
      </Card>
      <ol className="space-y-4">
        {rows.map((s, i) => {
          const id = (f) => `${uid}-${s.key}-${f}`;
          const err = (f) => state.fields[`items.${i}.${f}`];
          const isTask = s.kind === "TASK";
          return (
            <li key={s.key}>
              <Card>
                <CardHeader
                  title={`Step ${i + 1}`}
                  action={
                    <span className="flex">
                      <button
                        type="button"
                        className={iconButton}
                        aria-label={`Move step ${i + 1} up`}
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        aria-label={`Move step ${i + 1} down`}
                        disabled={i === rows.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        aria-label={`Remove step ${i + 1}`}
                        disabled={rows.length === 1}
                        onClick={() => setRows((r) => r.filter((_, n) => n !== i))}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </span>
                  }
                />
                <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field id={id("kind")} label="Type">
                    <Select id={id("kind")} value={s.kind} onChange={(e) => set(i, { kind: e.target.value })}>
                      <option value="TASK">Task for the team</option>
                      <option value="DOCUMENT_REQUEST">Document from the client</option>
                    </Select>
                  </Field>
                  <Field
                    id={id("days")}
                    label="Due after (days)"
                    hint="Counted from the start date"
                    error={err("offsetDays")}
                  >
                    <Input
                      id={id("days")}
                      type="number"
                      min={0}
                      max={730}
                      value={s.offsetDays}
                      onChange={(e) => set(i, { offsetDays: e.target.value })}
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field
                      id={id("title")}
                      label={isTask ? "What needs doing?" : "Which document?"}
                      error={err("title")}
                    >
                      <Input
                        id={id("title")}
                        value={s.title}
                        onChange={(e) => set(i, { title: e.target.value })}
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <Field
                      id={id("description")}
                      label={isTask ? "Details" : "Instructions for the client"}
                      error={err("description")}
                    >
                      <Input
                        id={id("description")}
                        value={s.description ?? ""}
                        onChange={(e) => set(i, { description: e.target.value })}
                      />
                    </Field>
                  </div>
                  {!isTask && (
                    <Field id={id("category")} label="Category" error={err("category")}>
                      <Select
                        id={id("category")}
                        value={s.category ?? "OTHER"}
                        onChange={(e) => set(i, { category: e.target.value })}
                      >
                        {DOCUMENT_CATEGORIES.map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                  {isTask && (
                    <>
                      <Field id={id("priority")} label="Priority">
                        <Select
                          id={id("priority")}
                          value={s.priority}
                          onChange={(e) => set(i, { priority: e.target.value })}
                        >
                          {PRIORITIES.map(([v, l]) => (
                            <option key={v} value={v}>
                              {l}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <div className="flex flex-col justify-end gap-2 text-sm">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="size-4 accent-royal-600"
                            checked={!!s.clientVisible}
                            onChange={(e) => set(i, { clientVisible: e.target.checked })}
                          />
                          Show to client
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="size-4 accent-royal-600"
                            checked={!!s.notifyClient}
                            onChange={(e) => set(i, { notifyClient: e.target.checked })}
                          />
                          Tell the client when done
                        </label>
                      </div>
                      <div className="sm:col-span-2">
                        <Field
                          id={id("lines")}
                          label="Checklist"
                          hint="Optional. One item per line."
                          error={err("checklist")}
                        >
                          <Textarea
                            id={id("lines")}
                            value={s.lines}
                            onChange={(e) => set(i, { lines: e.target.value })}
                          />
                        </Field>
                      </div>
                    </>
                  )}
                </CardBody>
              </Card>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-2">
        {[
          ["TASK", "Add task"],
          ["DOCUMENT_REQUEST", "Add document request"],
        ].map(([kind, label]) => (
          <Button
            key={kind}
            type="button"
            variant="secondary"
            disabled={rows.length >= 50}
            onClick={() =>
              setRows((r) => [...r, toRow({ ...blank(kind), offsetDays: r.at(-1)?.offsetDays ?? 0 })])
            }
          >
            <Plus className="size-4" aria-hidden /> {label}
          </Button>
        ))}
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {Object.keys(state.fields).length ? "Check the highlighted fields." : state.error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={state.busy}>
          {state.busy ? "Saving…" : "Save template"}
        </Button>
        <Button variant="secondary" href="/pro/templates">
          Cancel
        </Button>
      </div>
    </form>
  );
}
