import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { LinkTabs } from "@/components/dashboard/LinkTabs";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { can } from "@/server/policy";
import { requirePro } from "@/server/page-session";
import { getClient } from "@/server/modules/clients";
import { OverviewTab } from "./_tabs/Overview";
import { DocumentsTab } from "./_tabs/Documents";
import { TasksTab } from "./_tabs/Tasks";
import { ServicesTab } from "./_tabs/Services";
import { AppointmentsTab } from "./_tabs/Appointments";
import { NotesTab } from "./_tabs/Notes";
import { ActivityTab } from "./_tabs/Activity";

export const metadata = { title: "Client" };

const TABS = {
  overview: ["Overview", OverviewTab],
  documents: ["Documents", DocumentsTab],
  tasks: ["Tasks", TasksTab],
  services: ["Services", ServicesTab],
  appointments: ["Appointments", AppointmentsTab],
  notes: ["Notes", NotesTab],
  activity: ["Activity history", ActivityTab],
};

export default async function Page({ params, searchParams }) {
  const [ctx, { id }, sp] = await Promise.all([requirePro(), params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const client = await getClient(ctx, id).catch((e) => {
    if (e.status === 404) notFound(); // also for clients of another practice
    throw e;
  });
  const active = Object.hasOwn(TABS, sp.tab ?? "") ? sp.tab : "overview";
  const Tab = TABS[active][1];
  const counts = {
    documents: client.counts.openRequests,
    tasks: client.counts.openTasks,
    services: client.counts.activeServices,
  };
  return (
    <>
      <PageHeader
        title={client.displayName}
        description={[client.businessName, client.type].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            {client.status !== "ACTIVE" && <StatusBadge status={client.status} />}
            {client.status === "ACTIVE" && client.clientUserId && can(ctx.role, "messages:write") && (
              <Button href={`/pro/messages?new=${id}`} size="sm">
                Message
              </Button>
            )}
            <Button href="/pro/clients" variant="secondary" size="sm">
              All clients
            </Button>
          </>
        }
      />
      <LinkTabs
        label="Client sections"
        active={active}
        items={Object.entries(TABS).map(([tab, [label]]) => ({
          id: tab,
          label,
          count: counts[tab],
          href: tab === "overview" ? `/pro/clients/${id}` : `/pro/clients/${id}?tab=${tab}`,
        }))}
      />
      <Tab ctx={ctx} client={client} sp={sp} />
    </>
  );
}
