import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { fmtDateTime, MODES } from "@/lib/format";

const asked = (a) => a.status === "SCHEDULED" && a.proposedStartsAt;

/** The practice's appointments. Each title opens the appointment, where it can be moved or cancelled. */
export function AppointmentList({ title, rows, showClient = true, showMember, empty }) {
  return (
    <ListCard
      title={title}
      rows={rows}
      columns={[
        {
          key: "title",
          header: "Appointment",
          render: (r) => (
            <Link
              href={`/pro/appointments/${r.id}`}
              className="font-medium text-royal-700 [overflow-wrap:anywhere] hover:underline"
            >
              {r.title}
            </Link>
          ),
        },
        ...(showClient ? [{ key: "client", header: "Client", render: (r) => r.clientName ?? "" }] : []),
        { key: "startsAt", header: "When", render: (r) => fmtDateTime(r.startsAt) },
        ...(showMember ? [{ key: "with", header: "With", render: (r) => r.assigneeName ?? "" }] : []),
        { key: "mode", header: "Mode", render: (r) => MODES[r.mode] },
        {
          key: "status",
          header: "Status",
          render: (r) => <StatusBadge status={asked(r) ? "TIME_SUGGESTED" : r.status} />,
        },
      ]}
      empty={{ icon: CalendarCheck, title: "No appointments", text: "Nothing here yet.", ...empty }}
    />
  );
}
