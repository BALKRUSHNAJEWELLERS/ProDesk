import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/Extras";
import { TemplateBuilder } from "@/components/dashboard/TemplateBuilder";
import { requirePro } from "@/server/page-session";
import { getTemplate } from "@/server/modules/workflows";
import { can } from "@/server/policy";

export const metadata = { title: "Edit template" };

export default async function Page({ params }) {
  const [ctx, { id }] = await Promise.all([requirePro(), params]);
  if (!can(ctx.role, "templates:write")) redirect("/pro/templates");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTemplate(ctx, id).catch((e) => {
    if (e.status === 404) notFound();
    throw e;
  });
  return (
    <>
      <PageHeader
        title="Edit template"
        description="Changes apply the next time you start it, not to work in progress."
      />
      <TemplateBuilder
        template={{ id: t.id, name: t.name, description: t.description, items: t.items }}
        workspaceId={ctx.workspaceId}
      />
    </>
  );
}
