import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ApiForm } from "./ApiForm";

/** Name, mobile and password, shared by every role's settings page. */
export function AccountSettings({ user }) {
  return (
    <div className="grid max-w-3xl gap-6">
      <Card>
        <CardHeader title="Your details" description={`Signed in as ${user.email}`} />
        <CardBody>
          <ApiForm
            endpoint="/api/users/me"
            method="PATCH"
            submitLabel="Save details"
            fields={[
              { name: "name", label: "Full name", value: user.name, required: true },
              { name: "phone", label: "Mobile", value: user.phone ?? "", type: "tel", nullable: true },
            ]}
          />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Change password" description="Other devices are signed out when you change it." />
        <CardBody>
          <ApiForm
            endpoint="/api/users/me/password"
            method="POST"
            submitLabel="Change password"
            successMessage="Password changed"
            resetOnSuccess
            fields={[
              { name: "currentPassword", label: "Current password", type: "password", required: true },
              {
                name: "newPassword",
                label: "New password",
                type: "password",
                required: true,
                hint: "At least 12 characters",
              },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
