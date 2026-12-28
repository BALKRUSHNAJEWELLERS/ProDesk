import Link from "next/link";
import { UserCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Badge } from "@/components/ui/Badge";
import { FilterBar, NextPage } from "@/components/dashboard/FilterBar";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireAdmin } from "@/server/page-session";
import { listProfessionals, professionalFilter } from "@/server/modules/admin";
import { professions } from "@/config/site";
import { professionLabel } from "@/lib/format";
import { listParams } from "@/lib/list-params";

export const metadata = { title: "Professionals" };

export default async function Page({ searchParams }) {
  await requireAdmin();
  const { filters, cursor } = listParams(professionalFilter, await searchParams);
  const { items, nextCursor } = await listProfessionals(filters, { limit: 50, cursor });
  return (
    <>
      <PageHeader title="Professionals" description="Every professional account and where they stand." />
      <FilterBar
        action="/admin/professionals"
        placeholder="Name, email, city or registration number"
        values={filters}
        selects={[
          { name: "profession", label: "Any profession", options: professions.map((p) => [p.id, p.label]) },
          {
            name: "verified",
            label: "Verified or not",
            options: [
              ["yes", "Verified"],
              ["no", "Not verified"],
            ],
          },
        ]}
      />
      <ListCard
        title="Professionals"
        rows={items}
        columns={[
          {
            key: "name",
            header: "Name",
            render: (r) => (
              <Link
                href={`/admin/professionals/${r.id}`}
                className="font-medium text-royal-700 hover:underline"
              >
                {r.user.name}
              </Link>
            ),
          },
          { key: "type", header: "Profession", render: (r) => professionLabel(r.profession) },
          { key: "city", header: "City", render: (r) => r.city ?? "" },
          {
            key: "v",
            header: "Verification",
            render: (r) => <StatusBadge status={r.verifications[0]?.status ?? "NOT_SUBMITTED"} />,
          },
          {
            key: "listed",
            header: "Directory",
            render: (r) =>
              r.isListed && r.user.status === "ACTIVE" && r.verifications[0]?.status === "APPROVED" ? (
                <Link href={`/professionals/${r.slug}`} className="text-royal-700 hover:underline">
                  Public
                </Link>
              ) : (
                <Badge>Hidden</Badge>
              ),
          },
          { key: "acct", header: "Account", render: (r) => <StatusBadge status={r.user.status} /> },
        ]}
        empty={{ icon: UserCheck, title: "No professionals found", text: "Try a different filter." }}
      />
      <NextPage cursor={nextCursor} params={filters} />
    </>
  );
}
