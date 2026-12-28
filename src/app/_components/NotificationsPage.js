import Link from "next/link";
import { Bell } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { LinkTabs } from "@/components/dashboard/LinkTabs";
import { NotificationLink } from "@/components/notifications/NotificationLink";
import { listNotifications } from "@/server/modules/notifications";
import { fmtDateTime } from "@/lib/format";

/** The notification list, the same for clients, professionals and administrators. `base` is "/client" etc. */
export async function NotificationsPage({ user, base, sp }) {
  const unread = sp.show === "unread";
  const cursor = /^[0-9a-f-]{36}$/.test(sp.cursor ?? "") ? sp.cursor : undefined;
  const { items, unreadCount, nextCursor } = await listNotifications(
    { user },
    unread ? { unread: "1" } : {},
    { limit: 30, cursor },
  );
  const path = `${base}/notifications`;
  const query = (o) => `${path}?${new URLSearchParams({ ...(unread && { show: "unread" }), ...o })}`;
  return (
    <>
      <PageHeader
        title="Notifications"
        description={unreadCount ? `${unreadCount} unread` : "You are all caught up."}
        actions={
          <>
            {unreadCount > 0 && (
              <ApiButton endpoint="/api/notifications/read-all" method="POST" label="Mark all as read" />
            )}
            <Button href={`${base}/settings#notifications`} variant="secondary" size="sm">
              Settings
            </Button>
          </>
        }
      />
      <LinkTabs
        label="Show"
        active={unread ? "unread" : "all"}
        items={[
          { id: "all", label: "All", href: path },
          { id: "unread", label: "Unread", href: `${path}?show=unread`, count: unreadCount },
        ]}
      />
      <Card className="max-w-3xl">
        {items.length ? (
          <ul className="divide-y divide-ink-100">
            {items.map((n) => (
              <li key={n.id} className="flex items-start gap-3 px-5 py-4">
                <span
                  role="img"
                  className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-ink-200" : "bg-royal-600"}`}
                  aria-label={n.readAt ? "Read" : "Unread"}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {n.link ? (
                      <NotificationLink
                        id={n.id}
                        href={n.link}
                        unread={!n.readAt}
                        className="hover:text-royal-700"
                      >
                        {n.title}
                      </NotificationLink>
                    ) : (
                      n.title
                    )}
                  </p>
                  {n.body && <p className="whitespace-pre-line break-words text-sm text-ink-700">{n.body}</p>}
                  <p className="text-xs text-ink-500">{fmtDateTime(n.createdAt)}</p>
                </div>
                {!n.readAt && (
                  <ApiButton endpoint={`/api/notifications/${n.id}`} label="Mark read" variant="ghost" />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={Bell}
            title={unread ? "Nothing unread" : "No notifications"}
            text="Bookings, messages, documents and reminders will appear here."
          />
        )}
      </Card>
      {(cursor || nextCursor) && (
        <div className="mt-4 flex max-w-3xl justify-between text-sm">
          {cursor ? (
            <Link href={query({})} className="text-royal-700 hover:underline">
              Newest
            </Link>
          ) : (
            <span />
          )}
          {nextCursor && (
            <Link href={query({ cursor: nextCursor })} className="text-royal-700 hover:underline">
              Older
            </Link>
          )}
        </div>
      )}
    </>
  );
}
