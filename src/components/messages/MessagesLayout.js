import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/Extras";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { fmtDateTime } from "@/lib/format";
import { ChatThread } from "./ChatThread";

/**
 * Conversation list next to the open conversation. On a phone it is one or the other: `open` (an address with
 * a conversation or "new" in it) decides which.
 *   items      [{ id, name, subject, preview, at, unread }]
 *   active     { id, name, subject, page, endpoint } or null
 *   compose    { endpoint, people: [[id, name]], selected } or null when a new message is being written
 */
export function MessagesLayout({
  base,
  items,
  active,
  compose,
  open,
  missing,
  meId,
  workspaceId,
  canWrite,
  empty,
}) {
  if (!items.length && !compose)
    return (
      <Card>
        <EmptyState icon={MessageCircle} title="No conversations" text={empty} />
      </Card>
    );
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[19rem_1fr]">
      <Card className={`self-start overflow-hidden ${open ? "hidden lg:block" : ""}`}>
        <CardHeader title="Conversations" />
        {items.length ? (
          <ul className="max-h-[36rem] divide-y divide-ink-100 overflow-y-auto">
            {items.map((x) => (
              <li key={x.id}>
                <Link
                  href={`${base}?c=${x.id}`}
                  aria-current={x.id === active?.id ? "true" : undefined}
                  className={`block px-5 py-3 text-sm hover:bg-sky-50 ${x.id === active?.id ? "bg-sky-50" : ""}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className={`truncate ${x.unread ? "font-semibold text-navy-900" : "font-medium"}`}>
                      {x.name}
                    </span>
                    {x.unread > 0 && (
                      <span
                        className="rounded-full bg-royal-600 px-1.5 py-0.5 text-xs font-semibold text-white"
                        aria-label={`${x.unread} unread`}
                      >
                        {x.unread > 99 ? "99+" : x.unread}
                      </span>
                    )}
                  </span>
                  {x.subject && <span className="block truncate text-xs text-ink-700">{x.subject}</span>}
                  <span className="block truncate text-xs text-ink-500">{x.preview}</span>
                  <span className="text-xs text-ink-500">{fmtDateTime(x.at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-5 text-sm text-ink-500">No conversations yet.</p>
        )}
      </Card>
      <div className={`min-w-0 space-y-3 ${open ? "" : "hidden lg:block"}`}>
        <Button href={base} variant="ghost" size="sm" className="lg:hidden">
          All conversations
        </Button>
        {missing ? (
          <Card className="p-5 text-sm text-ink-700">{missing}</Card>
        ) : compose ? (
          <Card>
            <CardHeader title="New message" />
            <CardBody>
              <ApiForm
                endpoint={compose.endpoint}
                workspaceId={workspaceId}
                submitLabel="Send"
                redirectTo={`${base}?c={conversation.id}`}
                fields={[
                  {
                    name: "clientRecordId",
                    label: "To",
                    type: "select",
                    required: true,
                    value: compose.selected,
                    options: compose.people,
                    wide: true,
                  },
                  { name: "subject", label: "Subject (optional)", wide: true },
                  { name: "body", label: "Message", type: "textarea", required: true },
                ]}
              />
            </CardBody>
          </Card>
        ) : (
          active && (
            <ChatThread
              key={active.id}
              title={active.name}
              subject={active.subject}
              initial={active.page}
              meId={meId}
              endpoint={active.endpoint}
              workspaceId={workspaceId}
              canWrite={canWrite}
            />
          )
        )}
      </div>
    </div>
  );
}
