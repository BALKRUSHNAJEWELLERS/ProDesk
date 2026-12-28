import { PageHeader, StatCard } from "@/components/ui/Extras";
import { StatusCounts } from "@/components/dashboard/StatusCounts";
import { requirePro } from "@/server/page-session";
import { daysFromNow } from "@/lib/dates";
import { db } from "@/server/db";
import { clientScope, enquiryScope, workScope } from "@/server/modules/common";

export const metadata = { title: "Reports" };

async function breakdown(q, key) {
  const rows = await q;
  return Object.fromEntries(rows.map((r) => [r[key], r._count._all]));
}

// Counts only: no client data leaves the workspace.
export default async function Page() {
  const ctx = await requirePro();
  const since = daysFromNow(-30);
  const [tasks, clients, appts, consults, newClients, doneRecent] = await Promise.all([
    breakdown(
      ctx.db.task.groupBy({ by: ["status"], where: workScope(ctx), _count: { _all: true } }),
      "status",
    ),
    breakdown(
      ctx.db.clientRecord.groupBy({ by: ["status"], where: clientScope(ctx), _count: { _all: true } }),
      "status",
    ),
    breakdown(
      ctx.db.appointment.groupBy({
        by: ["status"],
        where: { startsAt: { gte: since }, ...workScope(ctx) },
        _count: { _all: true },
      }),
      "status",
    ),
    breakdown(
      db().consultationRequest.groupBy({
        by: ["status"],
        where: { workspaceId: ctx.workspaceId, ...enquiryScope(ctx) },
        _count: { _all: true },
      }),
      "status",
    ),
    ctx.db.clientRecord.count({ where: { createdAt: { gte: since }, ...clientScope(ctx) } }),
    ctx.db.task.count({ where: { status: "DONE", completedAt: { gte: since }, ...workScope(ctx) } }),
  ]);

  return (
    <>
      <PageHeader
        title="Reports"
        description="A summary of your practice. Appointments cover the last 30 days."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Clients added, last 30 days" value={newClients} />
        <StatCard label="Tasks completed, last 30 days" value={doneRecent} tone="success" />
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <StatusCounts title="Tasks" data={tasks} />
        <StatusCounts title="Clients" data={clients} />
        <StatusCounts title="Appointments" data={appts} />
        <StatusCounts title="Consultation requests" data={consults} />
      </div>
    </>
  );
}
