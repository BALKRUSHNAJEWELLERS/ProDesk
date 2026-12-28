import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/Extras";
import { TemplateBuilder } from "@/components/dashboard/TemplateBuilder";
import { requirePro } from "@/server/page-session";
import { can } from "@/server/policy";

export const metadata = { title: "New template" };

export default async function Page() {
  const ctx = await requirePro();
  if (!can(ctx.role, "templates:write")) redirect("/pro/templates");
  return (
    <>
      <PageHeader title="New template" description="Add the steps in the order you do them." />
      <TemplateBuilder workspaceId={ctx.workspaceId} />
    </>
  );
}
