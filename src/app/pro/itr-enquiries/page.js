import { ReceiptText } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Facts } from "@/components/ui/Facts";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { NextPage } from "@/components/dashboard/FilterBar";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requirePro } from "@/server/page-session";
import { itrFilter, listWorkspaceEnquiries } from "@/server/modules/itr";
import { can } from "@/server/policy";
import { fmtDateTime } from "@/lib/format";
import { sourceLabels } from "@/lib/itr";
import { listParams } from "@/lib/list-params";

export const metadata = { title: "ITR enquiries" };

export default async function Page({ searchParams }) {
  const [ctx, sp] = await Promise.all([requirePro(), searchParams]);
  const { filters, cursor } = listParams(itrFilter, sp);
  const { items, nextCursor } = await listWorkspaceEnquiries(ctx, filters, { limit: 20, cursor });
  const write = can(ctx.role, "itr:write");
  return (
    <>
      <PageHeader
        title="ITR enquiries"
        description="People who asked about ITR filing and were passed to your practice. Contact them, and agree the work and the fee directly."
      />
      {items.length ? (
        <div className="space-y-4">
          {items.map((e) => (
            <Card key={e.id}>
              <CardHeader
                title={e.name}
                description={`Financial year ${e.financialYear} · asked ${fmtDateTime(e.createdAt)}`}
                action={<StatusBadge status={e.status === "ASSIGNED" ? "NEW" : e.status} />}
              />
              <CardBody className="space-y-4">
                <Facts
                  className="sm:grid-cols-3"
                  items={[
                    ["Email", e.email],
                    ["Phone", e.phone],
                    ["Income from", sourceLabels(e.incomeSources).join(", ")],
                  ]}
                />
                {e.message && (
                  <p className="whitespace-pre-wrap rounded-lg bg-sky-50 p-3 text-sm">{e.message}</p>
                )}
                {write && (
                  <div className="flex flex-wrap gap-2">
                    {e.status === "ASSIGNED" && (
                      <ApiButton
                        endpoint={`/api/itr-enquiries/${e.id}`}
                        body={{ status: "CONTACTED" }}
                        label="Mark contacted"
                        variant="primary"
                        workspaceId={ctx.workspaceId}
                      />
                    )}
                    {e.status !== "CLOSED" && (
                      <ApiButton
                        endpoint={`/api/itr-enquiries/${e.id}`}
                        body={{ status: "CLOSED" }}
                        label="Close"
                        workspaceId={ctx.workspaceId}
                      />
                    )}
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={ReceiptText}
            title="No ITR enquiries"
            text="Enquiries that are passed to your practice appear here."
          />
        </Card>
      )}
      <NextPage cursor={nextCursor} params={filters} />
    </>
  );
}
