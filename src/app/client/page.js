import Link from "next/link";
import { FileUp, CalendarClock, MessagesSquare, ListChecks } from "lucide-react";
import { PageHeader, StatCard } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { UploadButton } from "@/components/dashboard/UploadButton";
import { requireClient } from "@/server/page-session";
import { clientOverview } from "@/server/modules/dashboard";
import { fmtDate, fmtDateTime } from "@/lib/format";

export const metadata = { title: "Overview" };

export default async function Overview() {
  const { user } = await requireClient();
  const o = await clientOverview(user.id);
  const first = user.name.split(" ")[0];
  return (
    <>
      <PageHeader
        title={`Welcome, ${first}`}
        description="Here is where your requests and documents stand."
        actions={
          <>
            <Button href="/client/service-requests" variant="secondary">
              Post a requirement
            </Button>
            <Button href="/professionals">Find a professional</Button>
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pending consultations" value={o.counts.pendingConsultations} />
        <StatCard
          label="Documents requested"
          value={o.counts.openRequests}
          tone={o.counts.openRequests ? "warning" : "success"}
        />
        <StatCard label="Upcoming appointments" value={o.counts.upcoming} />
        <StatCard
          label="Unread notifications"
          value={o.counts.unread}
          tone={o.counts.unread ? "warning" : "info"}
        />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <ListCard
          title="Needs your attention"
          description="Documents your professional is waiting for"
          action={
            <Link href="/client/document-requests" className="text-sm text-royal-700 hover:underline">
              View all
            </Link>
          }
          rows={o.requests}
          columns={[
            {
              key: "title",
              header: "Request",
              render: (r) => (
                <>
                  {r.title}
                  {r.reviewNote && (
                    <span className="block text-xs text-danger">Please replace: {r.reviewNote}</span>
                  )}
                </>
              ),
            },
            { key: "workspace", header: "From", render: (r) => r.workspace.name },
            { key: "dueAt", header: "Due", render: (r) => fmtDate(r.dueAt) || "No date" },
            {
              key: "act",
              header: "",
              render: (r) => (
                <UploadButton
                  label={r.state === "REJECTED" ? "Replace" : "Upload"}
                  start={`/api/portal/document-requests/${r.id}/upload`}
                  thenEndpoint={`/api/portal/document-requests/${r.id}/fulfil`}
                  queueLabel={r.title}
                />
              ),
            },
          ]}
          empty={{
            icon: FileUp,
            title: "Nothing to upload",
            text: "When a professional asks for a document, it will appear here.",
          }}
        />
        <ListCard
          title="Upcoming appointments"
          action={
            <Link href="/client/appointments" className="text-sm text-royal-700 hover:underline">
              View all
            </Link>
          }
          rows={o.appointments}
          columns={[
            { key: "title", header: "Appointment" },
            { key: "startsAt", header: "When", render: (r) => fmtDateTime(r.startsAt) },
            { key: "workspace", header: "With", render: (r) => r.workspace.name },
          ]}
          empty={{
            icon: CalendarClock,
            title: "No appointments",
            text: "Scheduled consultations will show up here.",
          }}
        />
        <ListCard
          title="Recent consultation requests"
          action={
            <Link href="/client/consultations" className="text-sm text-royal-700 hover:underline">
              View all
            </Link>
          }
          rows={o.consultations}
          columns={[
            {
              key: "pro",
              header: "Professional",
              render: (r) => r.workspace.professionalProfile?.user.name ?? "Professional",
            },
            {
              key: "startsAt",
              header: "Time",
              render: (r) => (r.startsAt ? fmtDateTime(r.startsAt) : "To be agreed"),
            },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
          ]}
          empty={{
            icon: MessagesSquare,
            title: "No requests yet",
            text: "Find a verified professional and request a consultation.",
            action: <Button href="/professionals">Find a professional</Button>,
          }}
        />
        <ListCard
          title="Tasks shared with you"
          rows={o.tasks}
          columns={[
            { key: "title", header: "Task" },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
            { key: "dueAt", header: "Due", render: (r) => fmtDate(r.dueAt) || "No date" },
          ]}
          empty={{
            icon: ListChecks,
            title: "No shared tasks",
            text: "Tasks your professional shares with you appear here.",
          }}
        />
      </div>
    </>
  );
}
