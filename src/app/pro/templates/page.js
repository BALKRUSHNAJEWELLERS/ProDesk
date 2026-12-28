import { Workflow } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { requirePro } from "@/server/page-session";
import { listTemplates } from "@/server/modules/workflows";
import { can } from "@/server/policy";
import { starterTemplates } from "@/data/workflow-templates";

export const metadata = { title: "Workflow templates" };

const Steps = ({ items }) => (
  <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-700">
    {items.map((s, i) => (
      <li key={i}>
        {s.kind === "DOCUMENT_REQUEST" ? `Request: ${s.title}` : s.title}
        <span className="text-ink-500">{s.offsetDays ? `, day ${s.offsetDays}` : ""}</span>
      </li>
    ))}
  </ol>
);

export default async function Page() {
  const ctx = await requirePro();
  const templates = await listTemplates(ctx);
  const have = new Set(templates.map((t) => t.name));
  const starters = starterTemplates.filter((t) => !have.has(t.name));
  const canEdit = can(ctx.role, "templates:write");
  return (
    <>
      <PageHeader
        title="Workflow templates"
        description="Repeatable work as a list of steps. Starting one for a client creates its tasks and document requests."
        actions={canEdit && <Button href="/pro/templates/new">New template</Button>}
      />
      {templates.length ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {templates.map((t) => (
            <Card key={t.id} className="self-start">
              <CardHeader title={t.name} description={t.description} />
              <CardBody className="space-y-4">
                <Steps items={t.items} />
                {canEdit && (
                  <div className="flex gap-2">
                    <Button href={`/pro/templates/${t.id}`} variant="secondary" size="sm">
                      Edit
                    </Button>
                    <ApiButton
                      endpoint={`/api/task-templates/${t.id}`}
                      method="DELETE"
                      label="Delete"
                      confirm="Delete this template? Work already started is kept."
                      workspaceId={ctx.workspaceId}
                    />
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={Workflow}
            title="No templates yet"
            text={
              canEdit
                ? "Add a ready-made one below, or build your own."
                : "Ask an owner or manager to add templates."
            }
          />
        </Card>
      )}
      {canEdit && starters.length > 0 && (
        <section className="mt-8 space-y-4" aria-label="Ready-made templates">
          <div>
            <h3 className="text-lg">Ready-made templates</h3>
            <p className="text-sm text-ink-500">
              Adding one makes your own copy that you can change. Check the steps against current rules before
              relying on them.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {starters.map((t) => (
              <Card key={t.key} className="self-start">
                <CardHeader
                  title={t.name}
                  description={t.description}
                  action={
                    <ApiButton
                      endpoint="/api/task-templates/starters"
                      method="POST"
                      body={{ key: t.key }}
                      label="Add"
                      variant="primary"
                      workspaceId={ctx.workspaceId}
                    />
                  }
                />
                <CardBody>
                  <Steps items={t.items} />
                </CardBody>
              </Card>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
