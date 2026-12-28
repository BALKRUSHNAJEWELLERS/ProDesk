import Link from "next/link";
import { notFound } from "next/navigation";
import { ScrollText } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Facts } from "@/components/ui/Facts";
import { ApiButton } from "@/components/dashboard/ApiButton";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { ListCard } from "@/components/dashboard/ListCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireAdmin } from "@/server/page-session";
import { getUser } from "@/server/modules/admin";
import { actionLabel, fmtDate, fmtDateTime, roleLabel } from "@/lib/format";
import { isUuid } from "@/lib/list-params";
import { now } from "@/lib/dates";

export const metadata = { title: "User" };

export default async function Page({ params }) {
  await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const u = await getUser(id).catch((e) => {
    if (e.status === 404) notFound();
    throw e;
  });
  const isAdmin = u.role === "SUPER_ADMIN";
  const endpoint = `/api/admin/users/${id}`;
  return (
    <>
      <PageHeader
        title={u.name}
        description={roleLabel(u.role)}
        actions={
          <>
            {u.professionalProfile && (
              <Button href={`/admin/professionals/${u.professionalProfile.id}`} variant="secondary" size="sm">
                Professional profile
              </Button>
            )}
            <Button href="/admin/users" variant="secondary" size="sm">
              All users
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Account" action={<StatusBadge status={u.status} />} />
            <CardBody>
              <Facts
                className="sm:grid-cols-2"
                items={[
                  ["Email", u.email],
                  ["Phone", u.phone],
                  ["Email verified", u.emailVerifiedAt ? fmtDate(u.emailVerifiedAt) : "No"],
                  ["Joined", fmtDate(u.createdAt)],
                  ["Signed in on", u.sessions === 1 ? "1 device" : `${u.sessions} devices`],
                  ["Last seen", u.lastSeenAt ? fmtDateTime(u.lastSeenAt) : "Not signed in now"],
                  ...(u.memberships.length
                    ? [
                        [
                          "Practices",
                          u.memberships
                            .map((m) => `${m.workspace.name} (${m.role.toLowerCase()})`)
                            .join(", "),
                        ],
                      ]
                    : []),
                  ...(u.lockedUntil > now()
                    ? [["Locked after failed logins", `Until ${fmtDateTime(u.lockedUntil)}`]]
                    : []),
                ]}
              />
            </CardBody>
          </Card>
          <ListCard
            title="Recent activity"
            description="Security events only. Client records, documents and messages are never shown here."
            rows={u.activity}
            columns={[
              { key: "at", header: "When", render: (r) => fmtDateTime(r.at) },
              { key: "action", header: "What", render: (r) => actionLabel(r.action) },
              {
                key: "outcome",
                header: "Result",
                render: (r) => (r.outcome === "allow" ? "Done" : r.outcome === "deny" ? "Refused" : "Failed"),
              },
              { key: "detail", header: "Detail", render: (r) => r.meta?.reason ?? r.ip ?? "" },
            ]}
            empty={{ icon: ScrollText, title: "No activity", text: "Sign-ins and changes appear here." }}
          />
        </div>
        <Card className="self-start">
          <CardHeader title="Manage" />
          <CardBody className="space-y-6">
            {isAdmin ? (
              <p className="text-sm text-ink-700">
                Administrator accounts are managed on the server, not on this page.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {u.status !== "SUSPENDED" && (
                    <ApiButton
                      endpoint={endpoint}
                      method="POST"
                      body={{ action: "SEND_PASSWORD_RESET" }}
                      label="Send password reset"
                      confirm={`Email a password reset link to ${u.email}?`}
                    />
                  )}
                  {u.status === "PENDING_VERIFICATION" && (
                    <ApiButton
                      endpoint={endpoint}
                      method="POST"
                      body={{ action: "RESEND_VERIFICATION" }}
                      label="Resend verification email"
                    />
                  )}
                  {u.sessions > 0 && (
                    <ApiButton
                      endpoint={endpoint}
                      method="POST"
                      body={{ action: "SIGN_OUT" }}
                      label="Sign out everywhere"
                      confirm={`Sign ${u.name} out on every device?`}
                    />
                  )}
                </div>
                {u.status === "SUSPENDED" ? (
                  <div className="space-y-2 text-sm text-ink-700">
                    <p>Suspended: this person cannot sign in and is not in the public directory.</p>
                    <ApiButton
                      endpoint={endpoint}
                      body={{ status: "ACTIVE" }}
                      label="Reinstate"
                      variant="primary"
                    />
                  </div>
                ) : (
                  <div>
                    <h4 className="font-sans text-sm font-semibold">Suspend this account</h4>
                    <p className="mb-3 mt-1 text-sm text-ink-500">
                      Signs the person out everywhere and hides a public profile. Nothing is deleted.
                    </p>
                    <ApiForm
                      endpoint={endpoint}
                      method="PATCH"
                      extra={{ status: "SUSPENDED" }}
                      submitLabel="Suspend"
                      successMessage="Suspended"
                      fields={[
                        {
                          name: "reason",
                          label: "Reason",
                          required: true,
                          wide: true,
                          hint: "Kept in the audit log. The person does not see it.",
                        },
                      ]}
                    />
                  </div>
                )}
              </>
            )}
            {u.professionalProfile && (
              <p className="text-sm">
                <Link
                  href={`/admin/professionals/${u.professionalProfile.id}`}
                  className="text-royal-700 hover:underline"
                >
                  Verification, plan and usage
                </Link>
              </p>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
