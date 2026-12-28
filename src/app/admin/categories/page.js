import { Tags } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ListCard } from "@/components/dashboard/ListCard";
import { Disclosure } from "@/components/dashboard/Disclosure";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { requireAdmin } from "@/server/page-session";
import { db } from "@/server/db";

export const metadata = { title: "Categories" };

const fields = (c) => [
  { name: "name", label: "Name", required: true, value: c?.name },
  {
    name: "slug",
    label: "Slug",
    required: true,
    value: c?.slug,
    hint: "lowercase-with-dashes, used in links",
  },
  { name: "description", label: "Description", type: "textarea", value: c?.description },
  {
    name: "listingMode",
    label: "Mode",
    type: "select",
    required: true,
    value: c?.listingMode ?? "STANDARD",
    options: [
      ["STANDARD", "Standard"],
      ["INFORMATIONAL", "Informational"],
    ],
  },
  {
    name: "sortOrder",
    label: "Position",
    type: "number",
    value: c?.sortOrder ?? 0,
    hint: "Lower comes first",
  },
];

export default async function Page() {
  await requireAdmin();
  const rows = await db().category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { services: true } } },
  });
  return (
    <>
      <PageHeader title="Categories" description="Informational categories never show fees or promotion." />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <ListCard
          title={`Categories (${rows.length})`}
          rows={rows}
          columns={[
            {
              key: "name",
              header: "Name",
              render: (r) => (
                <>
                  {r.name}
                  <span className="block text-xs text-ink-500">{r.slug}</span>
                </>
              ),
            },
            { key: "services", header: "Services", render: (r) => r._count.services },
            {
              key: "mode",
              header: "Mode",
              render: (r) =>
                r.listingMode === "INFORMATIONAL" ? (
                  <Badge tone="warning">Informational</Badge>
                ) : (
                  <Badge>Standard</Badge>
                ),
            },
            {
              key: "active",
              header: "Status",
              render: (r) => (r.isActive ? <Badge tone="success">Active</Badge> : <Badge>Hidden</Badge>),
            },
            {
              key: "act",
              header: "",
              render: (r) => (
                <ApiButton
                  endpoint={`/api/admin/categories/${r.id}`}
                  body={{ isActive: !r.isActive }}
                  label={r.isActive ? "Hide" : "Show"}
                />
              ),
            },
          ]}
          empty={{ icon: Tags, title: "No categories", text: "Create the first category." }}
        />
        <div className="space-y-6 self-start">
          <Card>
            <CardHeader title="New category" />
            <CardBody>
              <ApiForm
                endpoint="/api/admin/categories"
                submitLabel="Create"
                resetOnSuccess
                fields={fields()}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Edit" description="Changes show on the public site within a few minutes." />
            <CardBody className="space-y-2">
              {rows.map((c) => (
                <Disclosure key={c.id} label={c.name}>
                  <ApiForm endpoint={`/api/admin/categories/${c.id}`} method="PATCH" fields={fields(c)} />
                </Disclosure>
              ))}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
