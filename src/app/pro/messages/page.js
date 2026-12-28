import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { MessagesLayout } from "@/components/messages/MessagesLayout";
import { requirePro } from "@/server/page-session";
import { can } from "@/server/policy";
import {
  listConversations,
  listMessages,
  messageableClients,
  requireConversation,
} from "@/server/modules/messaging";

export const metadata = { title: "Messages" };
const UUID = /^[0-9a-f-]{36}$/;

export default async function Page({ searchParams }) {
  const [ctx, sp] = await Promise.all([requirePro(), searchParams]);
  const canWrite = can(ctx.role, "messages:write");
  const [{ items }, people] = await Promise.all([
    listConversations(ctx, { limit: 100 }),
    canWrite ? messageableClients(ctx) : [],
  ]);
  const composing = canWrite && sp.new !== undefined && people.length > 0;
  const asked = UUID.test(sp.c ?? "") ? sp.c : null;
  const id = composing ? null : (asked ?? items[0]?.id);
  const found = id && (await requireConversation(ctx, id).catch(() => null));
  return (
    <>
      <PageHeader
        title="Messages"
        description="Write to clients who have an account. New messages appear by themselves."
        actions={people.length > 0 && <Button href="/pro/messages?new">New message</Button>}
      />
      <MessagesLayout
        base="/pro/messages"
        open={Boolean(asked || composing)}
        items={items.map((c) => ({
          id: c.id,
          name: c.clientRecord.displayName,
          subject: c.subject,
          preview: c.messages[0]?.body,
          at: c.lastMessageAt,
          unread: c.unread,
        }))}
        active={
          found && {
            id,
            name: found.clientRecord.displayName,
            subject: found.subject,
            page: await listMessages(ctx, id, { limit: 30 }),
            endpoint: `/api/conversations/${id}`,
          }
        }
        missing={
          asked && !found && !composing
            ? "This conversation is not in the practice you are viewing. If you work in several practices, switch to the other one at the top of the page."
            : null
        }
        compose={
          composing && {
            endpoint: "/api/conversations",
            people: people.map((p) => [p.id, p.displayName]),
            selected: people.find((p) => p.id === sp.new)?.id,
          }
        }
        meId={ctx.user.id}
        workspaceId={ctx.workspaceId}
        canWrite={canWrite}
        empty={
          people.length
            ? "Start one with New message."
            : "You can write to clients once they have an account, for example after accepting their consultation."
        }
      />
    </>
  );
}
