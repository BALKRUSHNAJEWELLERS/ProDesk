import { fmtDate, fmtDateTime, fmtTime, MODES } from "@/lib/format";
import { categoryLabel } from "@/lib/documents";
import { ReviewBadge, StatusBadge } from "@/components/dashboard/StatusBadge";
import { Card } from "@/components/ui/Card";
import { OfflineTasks } from "./OfflineTasks";
import { DocumentAdder, RequestUpload } from "./OfflineUploads";

/** Simple list used by every part of the offline page. `row` returns { title, lines, aside, action }. */
function List({ items, row, empty }) {
  if (!items.length) return <Card className="p-8 text-center text-sm text-ink-500">{empty}</Card>;
  return (
    <Card>
      <ul className="divide-y divide-ink-100">
        {items.map((item) => {
          const r = row(item);
          return (
            <li key={item.id} className="space-y-2 px-4 py-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 font-medium text-navy-900 [overflow-wrap:anywhere]">{r.title}</p>
                {r.aside}
              </div>
              {r.lines.filter(Boolean).map((l) => (
                <p key={l} className="text-ink-500">
                  {l}
                </p>
              ))}
              {item.pending && <p className="text-xs text-warn">Waiting to be sent</p>}
              {r.action}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const appointments = (items) => ({
  id: "appointments",
  label: "Appointments",
  render: () => (
    <List
      items={items}
      empty="No upcoming appointments were saved."
      row={(a) => ({
        title: a.title,
        lines: [
          `${fmtDateTime(a.startsAt)} to ${fmtTime(a.endsAt)}`,
          [a.with, MODES[a.mode], a.location].filter(Boolean).join(" · "),
        ],
      })}
    />
  ),
});
const consultations = (items) => ({
  id: "consultations",
  label: "Consultations",
  render: () => (
    <List
      items={items}
      empty="No consultations were saved."
      row={(c) => ({
        title: c.with ?? "Consultation",
        aside: <StatusBadge status={c.status} />,
        lines: [
          c.startsAt ? fmtDateTime(c.startsAt) : "Time to be agreed",
          [c.service, MODES[c.mode]].filter(Boolean).join(" · "),
        ],
      })}
    />
  ),
});
const documents = (items, { client, adder }) => ({
  id: "documents",
  label: "Documents",
  render: () => (
    <div className="space-y-4">
      {adder}
      <List
        items={items}
        empty="No documents in the saved list."
        row={(d) => ({
          title: d.name,
          aside: <ReviewBadge status={d.reviewStatus} client={client} />,
          lines: [[d.with, categoryLabel(d.category), fmtDate(d.updatedAt)].filter(Boolean).join(" · ")],
        })}
      />
      <p className="text-xs text-ink-500">Only the list is kept. Opening a file needs a connection.</p>
    </div>
  ),
});
const notifications = (items) => ({
  id: "notifications",
  label: "Notifications",
  count: items.filter((n) => !n.readAt).length,
  render: () => (
    <List
      items={items}
      empty="No notifications were saved."
      row={(n) => ({ title: n.title, lines: [n.body, fmtDateTime(n.createdAt)] })}
    />
  ),
});

/** The parts of the offline page for this kind of account: [{ id, label, count, render }]. */
export function sectionsFor(kind, data) {
  const shared = [appointments(data.appointments), consultations(data.consultations)];
  if (kind === "pro")
    return [
      {
        id: "tasks",
        label: "Tasks",
        render: () => <OfflineTasks data={data} />,
      },
      ...shared,
      documents(data.documents, {
        adder: data.can.documents && <DocumentAdder clients={data.clients} workspaceId={data.workspaceId} />,
      }),
      notifications(data.notifications),
    ];
  return [
    {
      id: "requests",
      label: "To send",
      count: data.requests.filter((r) => !r.pending).length,
      render: () => (
        <List
          items={data.requests}
          empty="No documents were asked for."
          row={(r) => ({
            title: r.title,
            aside: <StatusBadge status={r.state} />,
            lines: [
              [r.practice, categoryLabel(r.category), r.dueAt && `due ${fmtDate(r.dueAt)}`]
                .filter(Boolean)
                .join(" · "),
              r.file,
            ],
            action: !r.pending && <RequestUpload request={r} />,
          })}
        />
      ),
    },
    ...shared,
    documents(data.documents, { client: true }),
    {
      id: "tasks",
      label: "Progress",
      render: () => (
        <List
          items={data.tasks}
          empty="No shared tasks were saved."
          row={(t) => ({
            title: t.title,
            aside: <StatusBadge status={t.status} />,
            lines: [[t.with, t.dueAt && `due ${fmtDate(t.dueAt)}`].filter(Boolean).join(" · ")],
          })}
        />
      ),
    },
    notifications(data.notifications),
  ];
}
