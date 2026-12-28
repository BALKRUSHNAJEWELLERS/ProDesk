import { PageHeader } from "@/components/ui/Extras";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { UploadButton } from "@/components/dashboard/UploadButton";
import { AccountSettings } from "@/components/dashboard/AccountSettings";
import { VerificationPanel } from "@/components/dashboard/VerificationPanel";
import { ProfessionalAvatar } from "@/components/ui/ProfessionalAvatar";
import { DeviceSettings } from "@/components/pwa/DeviceSettings";
import { NotificationSettings } from "@/app/_components/NotificationSettings";
import { requirePro } from "@/server/page-session";
import { isInformational } from "@/config/site";
import { latestVerification } from "@/server/modules/dashboard";

export const metadata = { title: "Settings" };

export default async function Page() {
  const ctx = await requirePro();
  const { profile, user } = ctx;
  const verification = await latestVerification(profile.id);
  const verified = verification?.status === "APPROVED";
  return (
    <>
      <PageHeader title="Settings" description="Your public profile, verification and account." />
      <div className="grid max-w-3xl gap-6">
        <VerificationPanel verification={verification} profile={profile} workspaceId={profile.workspaceId} />
        <Card>
          <CardHeader
            title="Public profile"
            description={
              verified
                ? "Visible in the directory when listing is on."
                : "You can publish your profile once you are verified."
            }
          />
          <CardBody className="space-y-5">
            <div className="flex items-center gap-4">
              <ProfessionalAvatar
                p={{ name: user.name, slug: profile.slug, hasPhoto: Boolean(profile.photoFileId) }}
                size="size-16"
              />
              <UploadButton
                label="Upload photo"
                purpose="profile-photo"
                accept=".png,.jpg,.jpeg,.webp"
                thenEndpoint="/api/professionals/me"
                thenMethod="PATCH"
                fileIdKey="photoFileId"
                workspaceId={profile.workspaceId}
              />
              <span className="text-xs text-ink-500">PNG, JPEG or WebP, up to 5 MB</span>
            </div>
            <ApiForm
              endpoint="/api/professionals/me"
              method="PATCH"
              workspaceId={profile.workspaceId}
              submitLabel="Save profile"
              fields={[
                {
                  name: "headline",
                  label: "Headline",
                  value: profile.headline ?? "",
                  nullable: true,
                  wide: true,
                  hint: "One line, e.g. GST and income tax for small businesses",
                },
                {
                  name: "bio",
                  label: "About you",
                  type: "textarea",
                  value: profile.bio ?? "",
                  nullable: true,
                },
                { name: "city", label: "City", value: profile.city ?? "", nullable: true },
                { name: "state", label: "State", value: profile.state ?? "", nullable: true },
                {
                  name: "experienceYears",
                  label: "Years of experience",
                  type: "number",
                  min: 0,
                  value: profile.experienceYears ?? "",
                  nullable: true,
                },
                {
                  name: "feeFrom",
                  label: "Consultation fee from (₹)",
                  type: "number",
                  min: 0,
                  step: 100,
                  value: profile.feeFrom ?? "",
                  nullable: true,
                  hint: isInformational(profile.profession)
                    ? "Not shown publicly for advocates and lawyers"
                    : undefined,
                },
                {
                  name: "languages",
                  label: "Languages",
                  type: "tags",
                  value: profile.languages.join(", "),
                  hint: "Comma separated",
                },
                {
                  name: "qualifications",
                  label: "Qualifications",
                  type: "tags",
                  value: profile.qualifications.join(", "),
                },
                {
                  name: "expertise",
                  label: "Areas of expertise",
                  type: "tags",
                  value: profile.expertise.join(", "),
                  wide: true,
                },
                {
                  name: "availabilityNote",
                  label: "Availability note",
                  value: profile.availabilityNote ?? "",
                  nullable: true,
                  wide: true,
                },
                {
                  name: "acceptingClients",
                  label: "Accepting new clients",
                  type: "checkbox",
                  value: profile.acceptingClients,
                },
                ...(verified
                  ? [
                      {
                        name: "isListed",
                        label: "List my profile in the public directory",
                        type: "checkbox",
                        value: profile.isListed,
                      },
                    ]
                  : []),
              ]}
            />
          </CardBody>
        </Card>
        <NotificationSettings user={user} />
        <DeviceSettings userId={user.id} />
        <AccountSettings user={{ name: user.name, email: user.email, phone: user.phone }} />
      </div>
    </>
  );
}
