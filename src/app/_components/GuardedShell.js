import { AppShell } from "@/components/layout/AppShell";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { Avatar } from "@/components/ui/Extras";
import { WorkspaceSwitcher } from "@/components/dashboard/WorkspaceSwitcher";
import { OfflineBar } from "@/components/pwa/OfflineBar";
import { InstallCard } from "@/components/pwa/InstallCard";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { getSettings } from "@/server/modules/settings";
import { notificationSummary } from "@/server/modules/notifications";
import { requirePro, requireRole } from "@/server/page-session";

/** Layout body for /client, /pro and /admin: validates the session and role, then draws the shell. */
export async function GuardedShell({ kind, nav, title, children }) {
  const { user, workspaces, workspaceId } = kind === "pro" ? await requirePro() : await requireRole(kind);
  const [{ unreadCount }, { notice }] = await Promise.all([notificationSummary({ user }), getSettings()]);
  return (
    <AppShell
      nav={nav}
      title={title}
      switcher={workspaces?.length > 1 && <WorkspaceSwitcher workspaces={workspaces} active={workspaceId} />}
      actions={
        <>
          <NotificationBell href={`/${kind}/notifications`} initial={unreadCount} />
          <span className="hidden text-sm text-ink-500 sm:inline">{user.name}</span>
          <Avatar name={user.name} size="size-8" />
          <LogoutButton userId={user.id} />
        </>
      }
    >
      <OfflineBar userId={user.id} kind={kind} workspaceId={workspaceId} />
      {kind !== "admin" && <InstallCard />}
      {notice && (
        <p role="status" className="mb-6 rounded-card border border-amber-200 bg-amber-50 p-4 text-sm">
          {notice}
        </p>
      )}
      {children}
    </AppShell>
  );
}
