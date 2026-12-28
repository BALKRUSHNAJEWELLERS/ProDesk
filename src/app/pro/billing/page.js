import { Gauge } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PlanUsage } from "@/components/dashboard/PlanUsage";
import { requirePro } from "@/server/page-session";
import { planUsage } from "@/server/modules/plan-limits";
import { getSettings } from "@/server/modules/settings";
import { listPlans } from "@/server/modules/subscriptions";
import { can } from "@/server/policy";
import { fmtLimit, LIMITS } from "@/lib/billing";
import { fmtDate } from "@/lib/format";

export const metadata = { title: "Plan and usage" };

// No buy buttons and no prices: nothing can be bought until a payment provider is set up (src/server/billing.js)
export default async function Page() {
  const ctx = await requirePro();
  if (!can(ctx.role, "billing:manage"))
    return (
      <Card>
        <EmptyState
          icon={Gauge}
          title="Plan and usage"
          text="Only the owner of this practice can see this."
        />
      </Card>
    );
  const [{ plan, subscription, usage }, plans, { enforcePlanLimits }] = await Promise.all([
    planUsage(ctx.workspaceId),
    listPlans({ activeOnly: true }),
    getSettings(),
  ]);
  const until = subscription?.planId === plan.id ? subscription.currentPeriodEnd : null;
  return (
    <>
      <PageHeader
        title="Plan and usage"
        description="What your practice uses, and what each plan includes."
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[24rem_1fr]">
        <Card className="self-start">
          <CardHeader
            title={`Your plan: ${plan.name}`}
            description={until ? `Until ${fmtDate(until)}. Nothing is charged.` : "Nothing is charged."}
          />
          <CardBody className="space-y-5">
            <PlanUsage usage={usage} />
            <p className="border-t border-ink-100 pt-4 text-sm text-ink-700">
              {enforcePlanLimits
                ? "At a limit you cannot add more, but everything you already have stays and keeps working."
                : "These limits are not applied yet. You can add as much as you need for now."}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Plans" description="Paid plans are not on sale yet." />
          <ul className="divide-y divide-ink-100">
            {plans.map((p) => (
              <li key={p.id} className="grid gap-3 p-5 md:grid-cols-[minmax(0,1fr)_1.4fr]">
                <div>
                  <h4 className="flex items-center gap-2 text-lg">
                    {p.name} {p.id === plan.id && <Badge tone="success">Your plan</Badge>}
                  </h4>
                  <p className="mt-1 text-sm text-ink-700">{p.description}</p>
                </div>
                <dl className="grid grid-cols-3 gap-3 text-sm">
                  {Object.entries(LIMITS).map(([kind, { field, label }]) => (
                    <div key={kind}>
                      <dt className="text-xs text-ink-500">{label}</dt>
                      <dd className="font-medium">{fmtLimit(kind, p[field])}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
