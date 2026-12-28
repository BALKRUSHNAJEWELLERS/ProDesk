import Link from "next/link";
import { ScrollText } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { NextPage } from "@/components/dashboard/FilterBar";
import { ListCard } from "@/components/dashboard/ListCard";
import { requireAdmin } from "@/server/page-session";
import { auditFilter, listAudit } from "@/server/modules/admin";
import { actionLabel, fmtDateTime } from "@/lib/format";
import { listParams } from "@/lib/list-params";

export const metadata = { title: "Audit log" };

const KINDS = [
  ["", "All actions"],
  ["admin.", "Administrators"],
  ["auth.", "Signing in and accounts"],
  ["authz.", "Refused access"],
  ["file.", "Files opened and uploaded"],
  ["workspace.", "Team changes"],
  ["client.", "Client records"],
];
const OUTCOMES = [
  ["", "Any result"],
  ["allow", "Allowed"],
  ["deny", "Refused"],
  ["error", "Failed"],
];

export default async function Page({ searchParams }) {
  await requireAdmin();
  const { filters, cursor } = listParams(
    auditFilter.pick({ action: true, outcome: true, actorId: true }),
    await searchParams,
  );
  const { items, nextCursor } = await listAudit(filters, { limit: 50, cursor });
  return (
    <>
      <PageHeader title="Audit log" description="Who did what, and when. Entries cannot be changed here." />
      <form className="mb-4 flex flex-wrap gap-3">
        {[
          ["action", "Kind of action", KINDS],
          ["outcome", "Result", OUTCOMES],
        ].map(([name, label, options]) => (
          <Select
            key={name}
            name={name}
            aria-label={label}
            defaultValue={filters[name] ?? ""}
            className="w-56!"
          >
            {options.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        ))}
        <Button type="submit" variant="secondary">
          Show
        </Button>
        {Object.keys(filters).length > 0 && (
          <Button href="/admin/audit" variant="ghost">
            Clear
          </Button>
        )}
      </form>
      <ListCard
        title="Entries"
        rows={items}
        columns={[
          { key: "at", header: "When", render: (r) => fmtDateTime(r.at) },
          { key: "action", header: "Action", render: (r) => actionLabel(r.action) },
          {
            key: "actor",
            header: "Who",
            render: (r) =>
              r.actor ? (
                <Link href={`/admin/users/${r.actor.id}`} className="text-royal-700 hover:underline">
                  {r.actor.name}
                </Link>
              ) : (
                "Not signed in"
              ),
          },
          {
            key: "outcome",
            header: "Result",
            render: (r) => (
              <Badge tone={r.outcome === "allow" ? "success" : "danger"}>
                {OUTCOMES.find(([v]) => v === r.outcome)?.[1] ?? r.outcome}
              </Badge>
            ),
          },
          {
            key: "resource",
            header: "On",
            render: (r) => <span className="break-all text-xs text-ink-500">{r.resource ?? ""}</span>,
          },
        ]}
        empty={{ icon: ScrollText, title: "No entries", text: "Try a different filter." }}
      />
      <NextPage cursor={nextCursor} params={filters} />
    </>
  );
}
