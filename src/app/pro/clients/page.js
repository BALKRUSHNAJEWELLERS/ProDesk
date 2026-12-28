import Link from "next/link";
import { Users } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requirePro } from "@/server/page-session";
import { clientFilter, listClients } from "@/server/modules/clients";
import { can } from "@/server/policy";

export const metadata = { title: "My clients" };

export default async function Page({ searchParams }) {
  const [ctx, sp] = await Promise.all([requirePro(), searchParams]);
  const parsed = clientFilter.safeParse({
    q: sp.q || undefined,
    tag: sp.tag || undefined,
    status: sp.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE",
  });
  const f = parsed.success ? parsed.data : { status: "ACTIVE" };
  const cursor = /^[0-9a-f-]{36}$/.test(sp.cursor ?? "") ? sp.cursor : undefined;
  const { items, nextCursor } = await listClients(ctx, f, { limit: 50, cursor });
  const filtered = Boolean(f.q || f.tag || f.status === "ARCHIVED" || cursor);
  const query = (extra) => `?${new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v))}`;
  const add = can(ctx.role, "clients:write") && <Button href="/pro/clients/new">Add client</Button>;
  return (
    <>
      <PageHeader
        title="My clients"
        description="People and businesses you work for. Only your team can see these records."
        actions={add}
      />
      <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
        <div className="min-w-0 flex-1 basis-60">
          <Input
            name="q"
            type="search"
            defaultValue={f.q}
            maxLength={100}
            placeholder="Name, business, email, phone or GSTIN"
            aria-label="Search clients"
          />
        </div>
        <Select name="status" defaultValue={f.status} aria-label="Status" className="w-36!">
          <option value="ACTIVE">Active</option>
          <option value="ARCHIVED">Archived</option>
        </Select>
        <Button type="submit" variant="secondary">
          Search
        </Button>
        {filtered && (
          <Button href="/pro/clients" variant="ghost">
            Clear
          </Button>
        )}
      </form>
      <ListCard
        title={f.tag ? `Clients tagged “${f.tag}”` : "Clients"}
        rows={items}
        columns={[
          {
            key: "displayName",
            header: "Client",
            render: (r) => (
              <Link href={`/pro/clients/${r.id}`} className="font-medium text-royal-700 hover:underline">
                {r.displayName}
              </Link>
            ),
          },
          {
            key: "business",
            header: "Business",
            render: (r) => [r.businessName, r.type].filter(Boolean).join(" · "),
          },
          {
            key: "contact",
            header: "Contact",
            render: (r) => <span className="break-all">{r.phone ?? r.email ?? ""}</span>,
          },
          { key: "activeServices", header: "Services" },
          { key: "openTasks", header: "Open tasks" },
          { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
        ]}
        empty={
          filtered
            ? { icon: Users, title: "No clients found", text: "Try a different search." }
            : {
                icon: Users,
                title: "No clients yet",
                text: "Add your first client, or accept a consultation request.",
                action: add,
              }
        }
      />
      {nextCursor && (
        <div className="mt-4 text-center">
          <Button href={query({ cursor: nextCursor })} variant="secondary">
            Next page
          </Button>
        </div>
      )}
    </>
  );
}
