import { ReceiptText } from "lucide-react";
import { EmptyState, PageHeader, StatCard } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Facts } from "@/components/ui/Facts";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { Disclosure } from "@/components/dashboard/Disclosure";
import { FilterBar, NextPage } from "@/components/dashboard/FilterBar";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { StatusCounts } from "@/components/dashboard/StatusCounts";
import { requireAdmin } from "@/server/page-session";
import { enquiryRecipients, enquirySummary, itrAdminFilter, listEnquiries } from "@/server/modules/itr";
import { getSettings } from "@/server/modules/settings";
import { fmtDateTime, professionLabel } from "@/lib/format";
import { sourceLabels } from "@/lib/itr";
import { listParams } from "@/lib/list-params";

export const metadata = { title: "ITR enquiries" };

function Enquiry({ e, recipients }) {
  const endpoint = `/api/admin/itr-enquiries/${e.id}`;
  const own = !e.workspaceId; // still with us
  return (
    <Card>
      <CardHeader
        title={e.name}
        description={`Financial year ${e.financialYear} · received ${fmtDateTime(e.createdAt)}`}
        action={<StatusBadge status={e.status} />}
      />
      <CardBody className="space-y-4">
        <Facts
          className="sm:grid-cols-3"
          items={[
            [
              "Email",
              <a key="m" href={`mailto:${e.email}`} className="text-royal-700 hover:underline">
                {e.email}
              </a>,
            ],
            [
              "Phone",
              e.phone && (
                <a key="p" href={`tel:${e.phone}`} className="text-royal-700 hover:underline">
                  {e.phone}
                </a>
              ),
            ],
            ["Income from", sourceLabels(e.incomeSources).join(", ")],
          ]}
        />
        {e.message && <p className="whitespace-pre-wrap rounded-lg bg-sky-50 p-3 text-sm">{e.message}</p>}
        {!own && (
          <p className="text-sm text-ink-700">
            Passed to {e.workspace?.professionalProfile?.user.name ?? e.workspace?.name}. They keep the status
            up to date from here.
          </p>
        )}
        {e.adminNote && <p className="text-sm text-ink-700">Note: {e.adminNote}</p>}
        <div className="flex flex-wrap gap-2">
          {own && e.status === "NEW" && (
            <ApiButton
              endpoint={endpoint}
              body={{ status: "CONTACTED" }}
              label="Mark contacted"
              variant="primary"
            />
          )}
          {own && e.status !== "CLOSED" && (
            <ApiButton endpoint={endpoint} body={{ status: "CLOSED" }} label="Close" />
          )}
          {own && e.status === "CLOSED" && (
            <ApiButton endpoint={endpoint} body={{ status: "NEW" }} label="Reopen" />
          )}
          <ApiButton
            endpoint={endpoint}
            method="DELETE"
            label="Delete"
            confirm={`Delete the enquiry from ${e.name} for good? Their details cannot be recovered.`}
          />
        </div>
        {own && e.status !== "CLOSED" && (
          <Disclosure label="Pass to a professional">
            {!e.consentAt ? (
              <p className="text-sm text-ink-700">
                This person has not agreed to their details being passed on. Contact them first.
              </p>
            ) : recipients.length ? (
              <ApiForm
                endpoint={endpoint}
                method="PATCH"
                submitLabel="Pass on"
                fields={[
                  {
                    name: "workspaceId",
                    label: "Professional",
                    type: "select",
                    required: true,
                    wide: true,
                    hint: "Verified, listed and accepting clients. They will see the contact details and message.",
                    options: recipients.map((r) => [
                      r.workspaceId,
                      [r.user.name, professionLabel(r.profession), r.city].filter(Boolean).join(", "),
                    ]),
                  },
                ]}
              />
            ) : (
              <p className="text-sm text-ink-700">Nobody listed is accepting clients at the moment.</p>
            )}
          </Disclosure>
        )}
        <Disclosure label={e.adminNote ? "Edit note" : "Add a note"}>
          <ApiForm
            endpoint={endpoint}
            method="PATCH"
            submitLabel="Save note"
            fields={[
              {
                name: "adminNote",
                label: "Note",
                type: "textarea",
                value: e.adminNote,
                nullable: true,
                hint: "Only administrators see this",
              },
            ]}
          />
        </Disclosure>
      </CardBody>
    </Card>
  );
}

export default async function Page({ searchParams }) {
  await requireAdmin();
  const { filters, cursor } = listParams(itrAdminFilter, await searchParams);
  const [summary, { items, nextCursor }, recipients, settings] = await Promise.all([
    enquirySummary(),
    listEnquiries(filters, { limit: 20, cursor }),
    enquiryRecipients(),
    getSettings(),
  ]);
  const n = (s) => summary.byStatus[s] ?? 0;
  return (
    <>
      <PageHeader
        title="ITR enquiries"
        description={
          settings.itrInterest
            ? "People who registered interest in ITR filing. The public form is open."
            : "The public form is closed. You can open it under Settings."
        }
        actions={
          <Button href="/itr-filing" variant="secondary" size="sm">
            Public page
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total enquiries"
          value={summary.total}
          hint={`${summary.lastWeek} in the last 7 days`}
        />
        <StatCard label="New" value={n("NEW")} tone={n("NEW") ? "warning" : "success"} />
        <StatCard label="With a professional" value={n("ASSIGNED")} />
        <StatCard label="Contacted" value={n("CONTACTED")} tone="success" hint={`${n("CLOSED")} closed`} />
      </div>
      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0">
          <FilterBar
            action="/admin/itr"
            placeholder="Name, email or phone"
            values={filters}
            selects={[
              {
                name: "status",
                label: "Any status",
                options: [
                  ["NEW", "New"],
                  ["ASSIGNED", "With a professional"],
                  ["CONTACTED", "Contacted"],
                  ["CLOSED", "Closed"],
                ],
              },
              { name: "year", label: "Any year", options: summary.byYear.map(({ year }) => [year, year]) },
            ]}
          />
          {items.length ? (
            <div className="space-y-4">
              {items.map((e) => (
                <Enquiry key={e.id} e={e} recipients={recipients} />
              ))}
            </div>
          ) : (
            <Card>
              <EmptyState
                icon={ReceiptText}
                title="No enquiries here"
                text="Interest registered on the public ITR page appears here."
              />
            </Card>
          )}
          <NextPage cursor={nextCursor} params={filters} />
        </div>
        <div className="self-start max-xl:order-first">
          <StatusCounts
            title="By financial year"
            data={Object.fromEntries(summary.byYear.map(({ year, count }) => [year, count]))}
            label={(year) => year}
          />
        </div>
      </div>
    </>
  );
}
