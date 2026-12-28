import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/Extras";
import { Card, CardBody } from "@/components/ui/Card";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { clientFields } from "@/components/dashboard/client-fields";
import { requirePro } from "@/server/page-session";
import { listOfferings } from "@/server/modules/catalogue";
import { listTemplates } from "@/server/modules/workflows";
import { can } from "@/server/policy";

export const metadata = { title: "Add a client" };

export default async function Page() {
  const ctx = await requirePro();
  if (!can(ctx.role, "clients:write")) redirect("/pro/clients");
  const [offerings, templates] = await Promise.all([
    listOfferings(ctx, { status: "ACTIVE" }),
    listTemplates(ctx),
  ]);
  return (
    <>
      <PageHeader
        title="Add a client"
        description="Only the name is required. You can fill in the rest later."
      />
      <Card className="max-w-3xl">
        <CardBody>
          <ApiForm
            endpoint="/api/clients"
            workspaceId={ctx.workspaceId}
            submitLabel="Add client"
            redirectTo="/pro/clients/{client.id}"
            fields={[
              ...clientFields(),
              {
                name: "offeringId",
                label: "Assign a service",
                type: "select",
                emptyLabel: "None for now",
                options: offerings.map((o) => [o.id, o.title]),
                hint: "Starts the service's workflow too, if it has one",
              },
              {
                name: "templateId",
                label: "Start a workflow",
                type: "select",
                emptyLabel: "None for now",
                options: templates.map((t) => [t.id, t.name]),
                hint: "Creates the tasks and document requests",
              },
            ]}
          />
        </CardBody>
      </Card>
    </>
  );
}
