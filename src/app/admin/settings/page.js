import { PageHeader } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { AccountSettings } from "@/components/dashboard/AccountSettings";
import { NotificationSettings } from "@/app/_components/NotificationSettings";
import { requireAdmin } from "@/server/page-session";
import { getSettings } from "@/server/modules/settings";
import { PLATFORM_SETTINGS } from "@/config/platform-settings";

export const metadata = { title: "Settings" };

const GROUPS = [
  [
    "Open and closed",
    "Takes effect at once. Existing accounts are not affected.",
    ["clientSignups", "professionalSignups", "itrInterest"],
  ],
  [
    "Plan limits",
    "Off: every practice can add as much as it needs. On: a practice at its limit cannot add more until you give it a larger plan, because plans cannot be bought yet.",
    ["enforcePlanLimits"],
  ],
  ["Notice", "Shown to everyone who is signed in.", ["notice"]],
  ["Contact details", "For the public contact page.", ["contactEmail", "contactPhone", "contactAddress"]],
];
const field = (name, value) => {
  const { label, hint, type } = PLATFORM_SETTINGS[name];
  // The boxes arrive filled in; emptying one clears the setting
  return type === "boolean"
    ? { name, label, type: "checkbox", value, wide: true }
    : {
        name,
        label,
        hint,
        type: type === "email" ? "email" : "text",
        value,
        empty: "",
        wide: name !== "contactPhone",
      };
};

export default async function Page() {
  const { user } = await requireAdmin();
  const settings = await getSettings();
  return (
    <>
      <PageHeader title="Settings" description="How the platform behaves, and your own account." />
      <div className="space-y-6">
        {GROUPS.map(([title, description, keys]) => (
          <Card key={title} className="max-w-3xl">
            <CardHeader title={title} description={description} />
            <CardBody>
              <ApiForm
                endpoint="/api/admin/settings"
                method="PATCH"
                fields={keys.map((k) => field(k, settings[k]))}
              />
            </CardBody>
          </Card>
        ))}
        <h2 className="pt-4 text-xl">Your account</h2>
        <NotificationSettings user={user} reminders={false} />
        <AccountSettings user={{ name: user.name, email: user.email, phone: user.phone }} />
        <Card className="max-w-3xl">
          <CardBody className="text-sm text-ink-700">
            Administrator accounts cannot be created from the website. They are provisioned on the server with
            <code className="mx-1 rounded bg-ink-100 px-1">npm run admin:create</code>.
          </CardBody>
        </Card>
      </div>
    </>
  );
}
