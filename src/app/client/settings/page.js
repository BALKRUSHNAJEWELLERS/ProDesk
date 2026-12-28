import { PageHeader } from "@/components/ui/Extras";
import { AccountSettings } from "@/components/dashboard/AccountSettings";
import { DeviceSettings } from "@/components/pwa/DeviceSettings";
import { NotificationSettings } from "@/app/_components/NotificationSettings";
import { requireClient } from "@/server/page-session";

export const metadata = { title: "Settings" };

export default async function Page() {
  const { user } = await requireClient();
  return (
    <>
      <PageHeader title="Settings" />
      <div className="space-y-6">
        <NotificationSettings user={user} />
        <DeviceSettings userId={user.id} />
        <AccountSettings user={{ name: user.name, email: user.email, phone: user.phone }} />
      </div>
    </>
  );
}
