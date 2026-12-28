import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Facts } from "@/components/ui/Facts";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { ListCard } from "@/components/dashboard/ListCard";
import { PlanUsage } from "@/components/dashboard/PlanUsage";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireAdmin } from "@/server/page-session";
import { getProfessional } from "@/server/modules/admin";
import { listEvents, listPlans } from "@/server/modules/subscriptions";
import { fmtDate, formatFee, formatLocation, professionLabel } from "@/lib/format";
import { isCurrent } from "@/lib/billing";
import { isUuid } from "@/lib/list-params";

export const metadata = { title: "Professional" };

export default async function Page({ params }) {
  await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const p = await getProfessional(id).catch((e) => {
    if (e.status === 404) notFound();
    throw e;
  });
  const [plans, events] = await Promise.all([listPlans(), listEvents(p.workspaceId, 10)]);
  const { plan, subscription, usage } = p.plan;
  const paying = subscription?.source === "GATEWAY" && isCurrent(subscription);
  const until = subscription?.planId === plan.id ? subscription.currentPeriodEnd : null;
  const planName = (planId) => plans.find((x) => x.id === planId)?.name ?? planId;
  const listed = p.isListed && p.user.status === "ACTIVE" && p.verifications[0]?.status === "APPROVED";
  return (
    <>
      <PageHeader
        title={p.user.name}
        description={professionLabel(p.profession)}
        actions={
          <>
            {listed && (
              <Button href={`/professionals/${p.slug}`} variant="secondary" size="sm">
                Public profile
              </Button>
            )}
            <Button href={`/admin/users/${p.user.id}`} variant="secondary" size="sm">
              Account
            </Button>
            <Button href="/admin/professionals" variant="secondary" size="sm">
              All
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Profile" action={<StatusBadge status={p.user.status} />} />
          <CardBody>
            <Facts
              items={[
                ["Email", p.user.email],
                ["Phone", p.user.phone],
                ["Place", formatLocation(p)],
                ["Experience", p.experienceYears != null && `${p.experienceYears} years`],
                ["Qualifications", p.qualifications.join(", ")],
                ["Expertise", p.expertise.join(", ")],
                [
                  "Registration given at sign-up",
                  [p.registrationBody, p.registrationNumber].filter(Boolean).join(" · "),
                ],
                ["Fee", formatFee(p.feeFrom)],
              ].map(([k, v]) => [k, v || null])}
            />
          </CardBody>
        </Card>
        <ListCard
          title="Verification"
          description="Every submission, newest first"
          rows={p.verifications}
          columns={[
            {
              key: "at",
              header: "Submitted",
              render: (v) => (
                <Link href={`/admin/verification/${v.id}`} className="text-royal-700 hover:underline">
                  {fmtDate(v.submittedAt)}
                </Link>
              ),
            },
            { key: "registrationBody", header: "Body" },
            { key: "decidedAt", header: "Decided", render: (v) => fmtDate(v.decidedAt) },
            { key: "status", header: "Status", render: (v) => <StatusBadge status={v.status} /> },
          ]}
          empty={{
            icon: ShieldCheck,
            title: "Nothing submitted",
            text: "This professional has not asked to be verified yet.",
          }}
        />
        <Card>
          <CardHeader
            title={`Plan: ${plan.name}`}
            description={
              until ? `${p.workspace.name} · until ${fmtDate(until)}` : `${p.workspace.name} · no end date`
            }
          />
          <CardBody>
            <PlanUsage usage={usage} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Change plan"
            description="Given by you, free of charge. The owner is told, and can keep everything already added."
          />
          <CardBody className="space-y-6">
            {paying ? (
              <p className="text-sm text-ink-700">
                This practice pays for its plan, so it changes it itself.
              </p>
            ) : (
              <ApiForm
                key={plan.id}
                endpoint={`/api/admin/workspaces/${p.workspaceId}/plan`}
                method="PUT"
                submitLabel="Change plan"
                successMessage="Plan changed"
                fields={[
                  {
                    name: "planId",
                    label: "Plan",
                    type: "select",
                    required: true,
                    value: plan.id,
                    options: plans.map((x) => [x.id, x.name]),
                  },
                  {
                    name: "endsOn",
                    label: "Last day",
                    type: "date",
                    hint: "Empty: until you change it",
                  },
                  { name: "note", label: "Note", wide: true, hint: "Only administrators see this" },
                ]}
              />
            )}
            {events.length > 0 && (
              <ul className="space-y-1 border-t border-ink-100 pt-4 text-sm text-ink-700">
                {events.map((e) => (
                  <li key={e.id}>
                    {fmtDate(e.createdAt)}: {planName(e.previousPlanId)} → {planName(e.planId)}
                    {e.note && ` (${e.note})`}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
