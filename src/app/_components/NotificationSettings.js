import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DeviceAlerts } from "@/components/notifications/DeviceAlerts";
import { NotificationPreferences } from "@/components/notifications/NotificationPreferences";
import { getSettings } from "@/server/modules/notifications";

/** Notification section of every settings page. */
export async function NotificationSettings({ user, reminders }) {
  const settings = await getSettings({ user });
  return (
    <Card id="notifications" className="max-w-3xl scroll-mt-20">
      <CardHeader
        title="Notifications"
        description="Everything always appears in the app. Choose what else you get."
      />
      <CardBody className="space-y-6">
        <NotificationPreferences initial={settings} reminders={reminders} />
        <div className="space-y-2 border-t border-ink-100 pt-5">
          <h4 className="font-sans text-sm font-semibold">This device</h4>
          <DeviceAlerts />
        </div>
      </CardBody>
    </Card>
  );
}
