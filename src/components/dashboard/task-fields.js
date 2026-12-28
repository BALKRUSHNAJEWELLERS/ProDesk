import { RECURRENCES } from "@/lib/recurrence";
import { istDate } from "@/lib/dates";

export const PRIORITIES = [
  ["LOW", "Low"],
  ["MEDIUM", "Medium"],
  ["HIGH", "High"],
];
export const TASK_STATUS = [
  ["TODO", "To do"],
  ["IN_PROGRESS", "In progress"],
  ["WAITING_ON_CLIENT", "Waiting on client"],
  ["DONE", "Done"],
];

/** ApiForm fields to create a task, or to edit `task`. Leave out `clients` when the client is fixed. */
export function taskFields({ task: t, members, clients }) {
  return [
    { name: "title", label: "Task", required: true, wide: true, value: t?.title },
    ...(clients
      ? [
          {
            name: "clientRecordId",
            label: "Client",
            type: "select",
            emptyLabel: "No client (internal)",
            nullable: true,
            options: clients,
            value: t?.clientRecordId,
            wide: true,
          },
        ]
      : []),
    {
      name: "assigneeId",
      label: "Assigned to",
      type: "select",
      emptyLabel: "Nobody yet",
      nullable: true,
      options: members.map((m) => [m.userId, m.name]),
      value: t?.assigneeId,
    },
    {
      name: "priority",
      label: "Priority",
      type: "select",
      required: true,
      options: PRIORITIES,
      value: t?.priority ?? "MEDIUM",
    },
    { name: "dueAt", label: "Deadline", type: "deadline", nullable: true, value: istDate(t?.dueAt) },
    {
      name: "recurrence",
      label: "Repeats",
      type: "select",
      emptyLabel: "Does not repeat",
      nullable: true,
      options: RECURRENCES,
      value: t?.recurrence,
    },
    {
      name: "recurUntil",
      label: "Stop repeating after",
      type: "date",
      nullable: true,
      value: istDate(t?.recurUntil),
      hint: "Optional. The next task is created when you finish this one.",
      wide: true,
    },
    { name: "description", label: "Details", type: "textarea", nullable: true, value: t?.description },
    {
      name: "checklist",
      label: "Checklist",
      type: "lines",
      hint: "One item per line. All must be ticked before the task can be completed.",
      value: t?.checklist?.map((i) => i.title).join("\n"),
    },
    { name: "clientVisible", label: "Show to client", type: "checkbox", value: t?.clientVisible },
    {
      name: "notifyClient",
      label: "Tell the client when done",
      type: "checkbox",
      value: t?.notifyClient,
    },
  ];
}
