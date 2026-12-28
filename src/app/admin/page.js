import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { PageHeader, StatCard } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConsultationChart } from "@/components/dashboard/ConsultationChart";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireAdmin } from "@/server/page-session";
import { adminOverview } from "@/server/modules/dashboard";
import { fmtDate, professionLabel } from "@/lib/format";

export const metadata = { title: "Overview" };

const Stat = ({ href, ...props }) => (
  <Link href={href} prefetch={false} className="rounded-card transition-shadow hover:shadow-lg">
    <StatCard {...props} />
  </Link>
);
const more = (href, label) => (
  <Link href={href} className="shrink-0 text-sm text-royal-700 hover:underline">
    {label}
  </Link>
);

export default async function Page() {
  await requireAdmin();
  const { counts: c, recent, activity } = await adminOverview();
  return (
    <>
      <PageHeader title="Platform overview" description="Live counts from the database." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          href="/admin/users"
          label="Total users"
          value={c.users}
          hint={`${c.clients} clients · ${c.signups} joined in the last 7 days`}
        />
        <Stat
          href="/admin/professionals"
          label="Total professionals"
          value={c.pros}
          hint={`${c.listed} in the public directory`}
        />
        <Stat
          href="/admin/professionals?verified=yes"
          label="Verified professionals"
          value={c.verified}
          tone="success"
          hint={`${c.pros - c.verified} not verified`}
        />
        <Stat
          href="/admin/verification"
          label="Pending approvals"
          value={c.pendingApprovals}
          tone={c.pendingApprovals ? "warning" : "success"}
          hint={`${c.pendingVerifications} new · ${c.underReview} under review`}
        />
        <Stat
          href="/admin/bookings"
          label="Consultation requests, last 30 days"
          value={c.consultations}
          hint={`${c.consultationsWaiting} waiting for an answer`}
        />
        <Stat href="/admin/bookings" label="Upcoming appointments" value={c.upcoming} />
        <Stat
          href="/admin/services"
          label="Active services"
          value={c.services}
          hint={`in ${c.categories} categories`}
        />
        <Stat
          href="/admin/itr"
          label="New ITR enquiries"
          value={c.newItr}
          tone={c.newItr ? "warning" : "success"}
        />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Consultation activity"
            description="Requests per day, last 30 days"
            action={more("/admin/reports", "All reports")}
          />
          <CardBody>
            <ConsultationChart report={activity} />
          </CardBody>
        </Card>
        <ListCard
          title="Verification queue"
          description="Oldest first"
          action={more("/admin/verification", "Open queue")}
          rows={recent}
          columns={[
            {
              key: "name",
              header: "Professional",
              render: (r) => (
                <>
                  <Link
                    href={`/admin/verification/${r.id}`}
                    className="font-medium text-royal-700 hover:underline"
                  >
                    {r.profile.user.name}
                  </Link>
                  <span className="block text-xs text-ink-500">{professionLabel(r.profile.profession)}</span>
                </>
              ),
            },
            { key: "submittedAt", header: "Submitted", render: (r) => fmtDate(r.submittedAt) },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
          ]}
          empty={{
            icon: ShieldCheck,
            title: "Queue is empty",
            text: "New verification submissions appear here.",
          }}
        />
      </div>
    </>
  );
}
