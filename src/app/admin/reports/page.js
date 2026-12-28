import { PageHeader, StatCard } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConsultationChart } from "@/components/dashboard/ConsultationChart";
import { LinkTabs } from "@/components/dashboard/LinkTabs";
import { StatusCounts } from "@/components/dashboard/StatusCounts";
import { requireAdmin } from "@/server/page-session";
import { activityReport, PERIODS, reportQuery, standingReport } from "@/server/modules/reports";
import { listPlans } from "@/server/modules/subscriptions";
import { fmtDate, roleLabel } from "@/lib/format";

export const metadata = { title: "Reports" };

const duration = (hours) =>
  hours == null
    ? "None decided"
    : hours < 1
      ? "Under 1 hour"
      : hours < 48
        ? `${Math.round(hours)} hours`
        : `${Math.round(hours / 24)} days`;

export default async function Page({ searchParams }) {
  await requireAdmin();
  const parsed = reportQuery.safeParse({ days: (await searchParams).days });
  const days = parsed.success ? parsed.data.days : 30;
  const [r, standing, plans] = await Promise.all([activityReport({ days }), standingReport(), listPlans()]);
  const signups = r.signups.clients + r.signups.professionals;
  return (
    <>
      <PageHeader
        title="Reports"
        description={`${fmtDate(r.from)} to ${fmtDate(r.to)}. Counts only: no names, messages or documents.`}
      />
      <LinkTabs
        label="Period"
        active={days}
        items={PERIODS.map(([d, label]) => ({ id: d, label, href: `/admin/reports?days=${d}` }))}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="New accounts"
          value={signups}
          hint={`${r.signups.clients} clients · ${r.signups.professionals} professionals`}
        />
        <StatCard label="Consultation requests" value={r.consultations.total} />
        <StatCard
          label="Verifications submitted"
          value={r.verification.submitted}
          hint={`Typical time to a decision: ${duration(r.verification.medianHours)}`}
        />
        <StatCard label="ITR enquiries" value={r.itrEnquiries} />
      </div>
      <Card className="mt-6">
        <CardHeader title="Consultation requests" description={`Per ${r.unit}`} />
        <CardBody>
          <ConsultationChart report={r} />
        </CardBody>
      </Card>
      <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <StatusCounts
          title="Consultation requests"
          description="By state today"
          data={r.consultations.byStatus}
        />
        <StatusCounts title="Appointments" description="That took place or were due" data={r.appointments} />
        <StatusCounts title="Service requests" description="Posted in the period" data={r.serviceRequests} />
        <StatusCounts
          title="Verification decisions"
          description="Made in the period"
          data={r.verification.decided}
        />
      </div>
      <h2 className="mb-4 mt-8 text-xl">Right now</h2>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        <StatusCounts title="Accounts" data={standing.accounts} />
        <StatusCounts title="Users by role" data={standing.roles} label={roleLabel} />
        <StatusCounts
          title="Practices by plan"
          description="All others are on the free plan"
          data={standing.plans}
          label={(id) => plans.find((p) => p.id === id)?.name ?? id}
        />
      </div>
    </>
  );
}
