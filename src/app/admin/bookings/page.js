import { CalendarCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireAdmin } from "@/server/page-session";
import { listAllConsultations, listAllServiceRequests } from "@/server/modules/admin";
import { fmtDateTime, professionLabel } from "@/lib/format";

export const metadata = { title: "Bookings" };

// Metadata only: administrators do not see messages, notes or documents.
export default async function Page() {
  await requireAdmin();
  const [{ items }, requests] = await Promise.all([
    listAllConsultations({ limit: 100 }),
    listAllServiceRequests({ limit: 100 }),
  ]);
  return (
    <>
      <PageHeader
        title="Bookings"
        description="Platform-wide, metadata only. Content stays private between client and professional."
      />
      <ListCard
        title={`Consultations (${items.length})`}
        rows={items}
        columns={[
          { key: "client", header: "Client", render: (r) => r.clientUser.name },
          { key: "ws", header: "Professional", render: (r) => r.workspace.name },
          {
            key: "startsAt",
            header: "Time",
            render: (r) => (r.startsAt ? fmtDateTime(r.startsAt) : "To be agreed"),
          },
          { key: "createdAt", header: "Sent", render: (r) => fmtDateTime(r.createdAt) },
          { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
        ]}
        empty={{
          icon: CalendarCheck,
          title: "No requests yet",
          text: "Requests clients send to professionals appear here.",
        }}
      />
      <div className="mt-6">
        <ListCard
          title={`Service requests (${requests.items.length})`}
          rows={requests.items}
          columns={[
            { key: "client", header: "Client", render: (r) => r.clientUser.name },
            { key: "profession", header: "Looking for", render: (r) => professionLabel(r.profession) },
            { key: "offers", header: "Responses", render: (r) => r._count.offers },
            { key: "createdAt", header: "Posted", render: (r) => fmtDateTime(r.createdAt) },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
          ]}
          empty={{
            icon: CalendarCheck,
            title: "No service requests",
            text: "Requirements that clients post appear here.",
          }}
        />
      </div>
    </>
  );
}
