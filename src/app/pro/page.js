import Link from "next/link";
import { CalendarClock, ListChecks, Inbox, ShieldAlert } from "lucide-react";
import { PageHeader, StatCard } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { VerificationBanner } from "@/components/dashboard/VerificationPanel";
import { requirePro } from "@/server/page-session";
import { can } from "@/server/policy";
import { proOverview } from "@/server/modules/dashboard";
import { fmtDate, fmtDateTime } from "@/lib/format";

export const metadata = { title: "Overview" };

export default async function Overview() {
  const ctx = await requirePro();
  const o = await proOverview(ctx);
  return (
    <>
      <PageHeader
        title={`Welcome, ${ctx.user.name.split(" ")[0]}`}
        description="Your practice at a glance."
        actions={can(ctx.role, "clients:write") && <Button href="/pro/clients/new">Add client</Button>}
      />
      {ctx.isOwnWorkspace && (
        <VerificationBanner
          status={o.verification?.status ?? "NOT_SUBMITTED"}
          note={o.verification?.decisionNote}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Active clients" value={o.counts.clients} />
        <StatCard
          label="New requests"
          value={o.counts.pendingConsultations}
          tone={o.counts.pendingConsultations ? "warning" : "info"}
        />
        <StatCard label="Open tasks" value={o.counts.openTasks} />
        <StatCard label="Appointments, next 7 days" value={o.counts.weekAppointments} />
        <StatCard
          label="Documents to review"
          value={o.counts.toReview}
          tone={o.counts.toReview ? "warning" : "info"}
        />
        <StatCard label="Documents awaited" value={o.counts.openRequests} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <ListCard
          title="Consultation requests"
          action={
            <Link href="/pro/consultations" className="text-sm text-royal-700 hover:underline">
              View all
            </Link>
          }
          rows={o.consultations}
          columns={[
            { key: "client", header: "From", render: (r) => r.clientUser.name },
            { key: "service", header: "Service", render: (r) => r.service?.name ?? "General" },
            {
              key: "startsAt",
              header: "Requested time",
              render: (r) => (r.startsAt ? fmtDateTime(r.startsAt) : "To be agreed"),
            },
            {
              key: "act",
              header: "",
              render: (r) => (
                <span className="flex gap-2">
                  <ApiButton
                    endpoint={`/api/workspace/consultations/${r.id}`}
                    body={{ action: "ACCEPT" }}
                    label="Accept"
                    workspaceId={ctx.workspaceId}
                    variant="primary"
                  />
                  <ApiButton
                    endpoint={`/api/workspace/consultations/${r.id}`}
                    body={{ action: "DECLINE" }}
                    label="Decline"
                    workspaceId={ctx.workspaceId}
                  />
                </span>
              ),
            },
          ]}
          empty={{
            icon: Inbox,
            title: "No new requests",
            text: "Requests from clients appear here once your profile is listed.",
          }}
        />
        <ListCard
          title="Upcoming appointments"
          action={
            <Link href="/pro/appointments" className="text-sm text-royal-700 hover:underline">
              View all
            </Link>
          }
          rows={o.appointments}
          columns={[
            {
              key: "title",
              header: "Appointment",
              render: (r) => (
                <Link href={`/pro/appointments/${r.id}`} className="text-royal-700 hover:underline">
                  {r.title}
                </Link>
              ),
            },
            { key: "client", header: "Client", render: (r) => r.clientRecord?.displayName ?? "" },
            { key: "startsAt", header: "When", render: (r) => fmtDateTime(r.startsAt) },
          ]}
          empty={{
            icon: CalendarClock,
            title: "Nothing scheduled",
            text: "Add an appointment to get started.",
            action: (
              <Button variant="secondary" href="/pro/appointments">
                Schedule
              </Button>
            ),
          }}
        />
        <ListCard
          title="Open tasks"
          action={
            <Link href="/pro/tasks" className="text-sm text-royal-700 hover:underline">
              View all
            </Link>
          }
          rows={o.tasks}
          columns={[
            { key: "title", header: "Task" },
            { key: "client", header: "Client", render: (r) => r.clientRecord?.displayName ?? "" },
            { key: "priority", header: "Priority", render: (r) => <StatusBadge status={r.priority} /> },
            { key: "dueAt", header: "Due", render: (r) => fmtDate(r.dueAt) || "No date" },
          ]}
          empty={{ icon: ListChecks, title: "No open tasks", text: "Create tasks to track deadlines." }}
        />
      </div>
    </>
  );
}
