import Link from "next/link";
import { Users } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { FilterBar, NextPage } from "@/components/dashboard/FilterBar";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireAdmin } from "@/server/page-session";
import { listUsers, userFilter } from "@/server/modules/admin";
import { professions } from "@/config/site";
import { fmtDate, roleLabel } from "@/lib/format";
import { listParams } from "@/lib/list-params";

export const metadata = { title: "Users" };

export default async function Page({ searchParams }) {
  await requireAdmin();
  const { filters, cursor } = listParams(userFilter, await searchParams);
  const { items, nextCursor } = await listUsers(filters, { limit: 50, cursor });
  return (
    <>
      <PageHeader title="Users" description="Every account on the platform. Open one to manage it." />
      <FilterBar
        action="/admin/users"
        placeholder="Search name or email"
        values={filters}
        selects={[
          {
            name: "role",
            label: "Any role",
            options: [
              ["CLIENT", "Client"],
              ...professions.map((p) => [p.id, p.label]),
              ["SUPER_ADMIN", "Administrator"],
            ],
          },
          {
            name: "status",
            label: "Any status",
            options: [
              ["ACTIVE", "Active"],
              ["PENDING_VERIFICATION", "Email unverified"],
              ["SUSPENDED", "Suspended"],
            ],
          },
        ]}
      />
      <ListCard
        title="Users"
        rows={items}
        columns={[
          {
            key: "name",
            header: "Name",
            render: (r) => (
              <Link href={`/admin/users/${r.id}`} className="font-medium text-royal-700 hover:underline">
                {r.name}
              </Link>
            ),
          },
          { key: "email", header: "Email", render: (r) => <span className="break-all">{r.email}</span> },
          { key: "role", header: "Role", render: (r) => roleLabel(r.role) },
          { key: "createdAt", header: "Joined", render: (r) => fmtDate(r.createdAt) },
          { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
        ]}
        empty={{ icon: Users, title: "No users match", text: "Try a different filter." }}
      />
      <NextPage cursor={nextCursor} params={filters} />
    </>
  );
}
