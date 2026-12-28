import { Layers } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ListCard } from "@/components/dashboard/ListCard";
import { Disclosure } from "@/components/dashboard/Disclosure";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { requireAdmin } from "@/server/page-session";
import { db } from "@/server/db";

export const metadata = { title: "Services" };

const fields = (cats, s) => [
  { name: "name", label: "Name", required: true, value: s?.name },
  {
    name: "slug",
    label: "Slug",
    required: true,
    value: s?.slug,
    hint: "lowercase-with-dashes, used in links",
  },
  {
    name: "categoryId",
    label: "Category",
    type: "select",
    required: true,
    value: s?.categoryId,
    options: cats.map((c) => [c.id, c.name]),
  },
  { name: "summary", label: "Summary", type: "textarea", value: s?.summary },
];

export default async function Page() {
  await requireAdmin();
  const [rows, cats] = await Promise.all([
    db().service.findMany({
      orderBy: [{ category: { name: "asc" } }, { name: "asc" }],
      include: { category: { select: { name: true } }, _count: { select: { offerings: true } } },
    }),
    db().category.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, isActive: true },
    }),
  ]);
  return (
    <>
      <PageHeader title="Services" description="The catalogue professionals choose from." />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <ListCard
          title={`Services (${rows.length})`}
          rows={rows}
          columns={[
            { key: "name", header: "Service" },
            { key: "cat", header: "Category", render: (r) => r.category.name },
            { key: "n", header: "Offered by", render: (r) => r._count.offerings },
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
                  endpoint={`/api/admin/services/${r.id}`}
                  body={{ isActive: !r.isActive }}
                  label={r.isActive ? "Hide" : "Show"}
                />
              ),
            },
          ]}
          empty={{ icon: Layers, title: "No services", text: "Create the first service." }}
        />
        <div className="space-y-6 self-start">
          <Card>
            <CardHeader title="New service" />
            <CardBody>
              <ApiForm
                endpoint="/api/admin/services"
                submitLabel="Create"
                resetOnSuccess
                fields={fields(cats.filter((c) => c.isActive))}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Edit" description="Changes show on the public site within a few minutes." />
            <CardBody className="space-y-2">
              {rows.map((s) => (
                <Disclosure key={s.id} label={s.name}>
                  <ApiForm endpoint={`/api/admin/services/${s.id}`} method="PATCH" fields={fields(cats, s)} />
                </Disclosure>
              ))}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
