import Link from "next/link";
import { Gauge } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { Disclosure } from "@/components/dashboard/Disclosure";
import { ListCard } from "@/components/dashboard/ListCard";
import { NextPage } from "@/components/dashboard/FilterBar";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireAdmin } from "@/server/page-session";
import { billingEnabled } from "@/server/billing";
import { getSettings } from "@/server/modules/settings";
import { listPlans, listSubscriptions } from "@/server/modules/subscriptions";
import { fmtLimit, fmtPaise, FREE_PLAN, LIMITS } from "@/lib/billing";
import { fmtDate } from "@/lib/format";
import { isUuid } from "@/lib/list-params";

export const metadata = { title: "Plans" };

const rupees = (paise) => (paise == null ? null : paise / 100);
const unlimited = "Empty: unlimited";
const fields = (p) => [
  { name: "name", label: "Name", required: true, value: p.name },
  { name: "description", label: "Description", required: true, wide: true, value: p.description },
  ...(p.id === FREE_PLAN
    ? []
    : [
        ["monthlyPrice", "Price per month (₹)", rupees(p.monthlyPaise)],
        ["annualPrice", "Price per year (₹)", rupees(p.annualPaise)],
      ].map(([name, label, value]) => ({
        name,
        label,
        value,
        type: "number",
        min: 1,
        nullable: true,
        hint: "Before GST. Empty: not on sale",
      }))),
  ...[
    ["maxMembers", "Team members, owner included"],
    ["maxClients", "Active clients"],
    ["maxStorageMb", "Document storage (MB)"],
  ].map(([name, label]) => ({
    name,
    label,
    value: p[name],
    type: "number",
    min: 1,
    nullable: true,
    hint: unlimited,
  })),
  ...(p.id === FREE_PLAN
    ? []
    : [{ name: "isActive", label: "Show this plan to practices", type: "checkbox", value: p.isActive }]),
];

export default async function Page({ searchParams }) {
  await requireAdmin();
  const { cursor } = await searchParams;
  const [plans, subs, settings] = await Promise.all([
    listPlans(),
    listSubscriptions({ limit: 50, cursor: isUuid(cursor) ? cursor : undefined }),
    getSettings(),
  ]);
  return (
    <>
      <PageHeader title="Plans" description="What each plan includes, and which practices are on one." />
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <Card className="p-5 text-sm">
          <p className="flex items-center gap-2 font-medium">
            Payments <Badge>{billingEnabled() ? "On" : "Off"}</Badge>
          </p>
          <p className="mt-2 text-ink-700">
            No payment provider is set up, so nobody can buy a plan and nothing is charged. Prices entered
            here are not shown to anyone yet.
          </p>
        </Card>
        <Card className="p-5 text-sm">
          <p className="flex items-center gap-2 font-medium">
            Plan limits{" "}
            <Badge tone={settings.enforcePlanLimits ? "success" : "neutral"}>
              {settings.enforcePlanLimits ? "Enforced" : "Not enforced"}
            </Badge>
          </p>
          <p className="mt-2 text-ink-700">
            {settings.enforcePlanLimits
              ? "A practice at its limit cannot add more until you give it a larger plan."
              : "Usage is measured, but nobody is stopped."}{" "}
            <Link href="/admin/settings" className="text-royal-700 hover:underline">
              Change under Settings
            </Link>
          </p>
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {plans.map((p) => (
          <Card key={p.id}>
            <CardHeader
              title={p.name}
              description={p.description}
              action={!p.isActive && <Badge>Hidden</Badge>}
            />
            <CardBody className="space-y-4">
              <dl className="grid grid-cols-3 gap-3 text-sm">
                {Object.entries(LIMITS).map(([kind, { field, label }]) => (
                  <div key={kind}>
                    <dt className="text-xs text-ink-500">{label}</dt>
                    <dd className="font-medium">{fmtLimit(kind, p[field])}</dd>
                  </div>
                ))}
              </dl>
              {p.id !== FREE_PLAN && (
                <p className="text-sm text-ink-700">
                  Monthly: {fmtPaise(p.monthlyPaise)} · Yearly: {fmtPaise(p.annualPaise)}
                </p>
              )}
              <Disclosure label="Edit">
                <ApiForm endpoint={`/api/admin/plans/${p.id}`} method="PATCH" fields={fields(p)} />
              </Disclosure>
            </CardBody>
          </Card>
        ))}
      </div>
      <div className="mt-6">
        <ListCard
          title="Practices with a plan"
          description="Everyone else is on the free plan. Change a practice's plan on the professional's page."
          rows={subs.items}
          columns={[
            {
              key: "ws",
              header: "Practice",
              render: (s) =>
                s.workspace.professionalProfile ? (
                  <Link
                    href={`/admin/professionals/${s.workspace.professionalProfile.id}`}
                    className="font-medium text-royal-700 hover:underline"
                  >
                    {s.workspace.name}
                  </Link>
                ) : (
                  s.workspace.name
                ),
            },
            { key: "plan", header: "Plan", render: (s) => s.plan.name },
            {
              key: "source",
              header: "How",
              render: (s) =>
                s.source === "MANUAL"
                  ? "Given by us"
                  : s.interval === "ANNUAL"
                    ? "Paid yearly"
                    : "Paid monthly",
            },
            {
              key: "end",
              header: "Until",
              render: (s) => (s.currentPeriodEnd ? fmtDate(s.currentPeriodEnd) : "No end date"),
            },
            {
              key: "status",
              header: "Status",
              render: (s) => <StatusBadge status={s.isCurrent ? s.status : "EXPIRED"} />,
            },
          ]}
          empty={{ icon: Gauge, title: "None yet", text: "Every practice is on the free plan." }}
        />
        <NextPage cursor={subs.nextCursor} params={{}} />
      </div>
    </>
  );
}
