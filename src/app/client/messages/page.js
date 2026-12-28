import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { MessagesLayout } from "@/components/messages/MessagesLayout";
import { requireClient } from "@/server/page-session";
import { myProfessionals } from "@/server/modules/dashboard";
import { listOwnConversations, listOwnMessages, requireOwnConversation } from "@/server/modules/messaging";

export const metadata = { title: "Messages" };
const UUID = /^[0-9a-f-]{36}$/;

export default async function Page({ searchParams }) {
  const [{ user }, sp] = await Promise.all([requireClient(), searchParams]);
  const actor = { user };
  const [{ items }, people] = await Promise.all([
    listOwnConversations(actor, { limit: 100 }),
    myProfessionals(user.id),
  ]);
  const composing = sp.new !== undefined && people.length > 0;
  const asked = UUID.test(sp.c ?? "") ? sp.c : null;
  const id = composing ? null : (asked ?? items[0]?.id);
  const found = id && (await requireOwnConversation(actor, id).catch(() => null));
  return (
    <>
      <PageHeader
        title="Messages"
        description="Write to your professionals. New messages appear by themselves."
        actions={people.length > 0 && <Button href="/client/messages?new">New message</Button>}
      />
      <MessagesLayout
        base="/client/messages"
        open={Boolean(asked || composing)}
        items={items.map((c) => ({
          id: c.id,
          name: c.workspace.name,
          subject: c.subject,
          preview: c.messages[0]?.body,
          at: c.lastMessageAt,
          unread: c.unread,
        }))}
        active={
          found && {
            id,
            name: found.workspace.name,
            subject: found.subject,
            page: await listOwnMessages(actor, id, { limit: 30 }),
            endpoint: `/api/portal/conversations/${id}`,
          }
        }
        missing={asked && !found && !composing ? "This conversation does not exist." : null}
        compose={
          composing && {
            endpoint: "/api/portal/conversations",
            people: people.map((p) => [p.id, p.workspace]),
            selected: people.find((p) => p.id === sp.new)?.id ?? (people.length === 1 ? people[0].id : null),
          }
        }
        meId={user.id}
        canWrite
        empty={
          people.length
            ? "Start one with New message."
            : "Once a professional accepts your request, you can message each other here."
        }
      />
    </>
  );
}
