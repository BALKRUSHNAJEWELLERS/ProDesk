import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { FilterBar, NextPage } from "@/components/dashboard/FilterBar";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireAdmin } from "@/server/page-session";
import { listVerifications, verificationFilter } from "@/server/modules/admin";
import { professions } from "@/config/site";
import { fmtDate, professionLabel } from "@/lib/format";
import { listParams } from "@/lib/list-params";

export const metadata = { title: "Verification" };

export default async function Page({ searchParams }) {
  await requireAdmin();
  const { filters, cursor } = listParams(verificationFilter, await searchParams);
  const query = { status: "open", ...filters };
  const { items, nextCursor } = await listVerifications(query, { limit: 50, cursor });
  return (
    <>
      <PageHeader
        title="Verification"
        description="Check each professional's qualifications, registration and documents before they can be listed."
      />
      <FilterBar
        action="/admin/verification"
        placeholder="Name, email or registration number"
        values={filters}
        selects={[
          {
            name: "status",
            label: "Needs review",
            options: [
              ["PENDING", "New only"],
              ["UNDER_REVIEW", "Under review only"],
              ["MORE_INFO_REQUESTED", "Information requested"],
              ["APPROVED", "Verified"],
              ["REJECTED", "Rejected"],
            ],
          },
          { name: "profession", label: "Any profession", options: professions.map((p) => [p.id, p.label]) },
        ]}
      />
      <ListCard
        title={query.status === "open" ? "Waiting for review, oldest first" : "Submissions"}
        rows={items}
        columns={[
          {
            key: "name",
            header: "Professional",
            render: (s) => (
              <Link
                href={`/admin/verification/${s.id}`}
                className="font-medium text-royal-700 hover:underline"
              >
                {s.profile.user.name}
              </Link>
            ),
          },
          { key: "type", header: "Profession", render: (s) => professionLabel(s.profile.profession) },
          {
            key: "reg",
            header: "Registration",
            render: (s) => `${s.registrationBody} · ${s.registrationNumber}`,
          },
          { key: "docs", header: "Documents", render: (s) => s.documents.length },
          { key: "submittedAt", header: "Submitted", render: (s) => fmtDate(s.submittedAt) },
          { key: "status", header: "Status", render: (s) => <StatusBadge status={s.status} /> },
        ]}
        empty={{ icon: ShieldCheck, title: "Nothing here", text: "No submissions match this filter." }}
      />
      <NextPage cursor={nextCursor} params={filters} />
    </>
  );
}
