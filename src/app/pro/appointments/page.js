import Link from "next/link";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { LinkTabs } from "@/components/dashboard/LinkTabs";
import { AppointmentList } from "@/components/appointments/AppointmentList";
import { newAppointmentFields } from "@/components/appointments/appointment-fields";
import { requirePro } from "@/server/page-session";
import { can } from "@/server/policy";
import { listAppointments } from "@/server/modules/appointments";
import { clientOptions } from "@/server/modules/clients";
import { listAssignees } from "@/server/modules/workspaces";
import { isDay } from "@/lib/calendar";
import { fromIstInput, now } from "@/lib/dates";

export const metadata = { title: "Appointments" };

const VIEWS = {
  upcoming: { label: "Upcoming", empty: "New bookings and appointments appear here." },
  asked: { label: "New time asked", empty: "When a client asks for another time, it appears here." },
  past: { label: "Past and cancelled", empty: "Finished appointments appear here." },
};

export default async function Page({ searchParams }) {
  const [ctx, sp] = await Promise.all([requirePro(), searchParams]);
  const view = Object.hasOwn(VIEWS, sp.view ?? "") ? sp.view : "upcoming";
  const cursor = /^[0-9a-f-]{36}$/.test(sp.cursor ?? "") ? sp.cursor : undefined;
  const at = now();
  const filters = {
    upcoming: { status: "SCHEDULED", endsAfter: at },
    asked: { proposed: true },
    past: { closedBefore: at, newestFirst: true },
  };
  const canEdit = can(ctx.role, "appointments:write");
  const [appts, asked, clients, members] = await Promise.all([
    listAppointments(ctx, filters[view], { limit: 50, cursor }),
    listAppointments(ctx, filters.asked, { limit: 99 }),
    canEdit ? clientOptions(ctx) : [],
    listAssignees(ctx).then((ms) => ms.map((m) => [m.userId, m.name])),
  ]);
  const href = (v) => (v === "upcoming" ? "/pro/appointments" : `/pro/appointments?view=${v}`);
  return (
    <>
      <PageHeader
        title="Appointments"
        description="Clients are told about every booking, change and cancellation, and both sides get reminders."
        actions={
          <>
            <Button href="/pro/availability" variant="secondary">
              Availability
            </Button>
            <Button href="/pro/calendar" variant="secondary">
              Calendar
            </Button>
          </>
        }
      />
      <LinkTabs
        label="Show"
        active={view}
        items={Object.entries(VIEWS).map(([id, v]) => ({
          id,
          label: v.label,
          href: href(id),
          count: id === "asked" ? asked.items.length : 0,
        }))}
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3">
          <AppointmentList
            title={VIEWS[view].label}
            rows={appts.items}
            showMember={members.length > 1}
            empty={{ text: VIEWS[view].empty }}
          />
          {appts.nextCursor && (
            <p className="text-right text-sm">
              <Link
                href={`/pro/appointments?${new URLSearchParams({ view, cursor: appts.nextCursor })}`}
                className="text-royal-700 hover:underline"
              >
                More
              </Link>
            </p>
          )}
        </div>
        {canEdit && (
          <Card className="self-start" id="new">
            <CardHeader title="New appointment" description="Times are India Standard Time." />
            <CardBody>
              <ApiForm
                key={sp.date}
                endpoint="/api/appointments"
                workspaceId={ctx.workspaceId}
                submitLabel="Schedule"
                successMessage="Scheduled"
                resetOnSuccess
                fields={newAppointmentFields({
                  clients,
                  members,
                  meId: ctx.user.id,
                  startsAt: isDay(sp.date) ? fromIstInput(`${sp.date}T10:00`) : null,
                })}
              />
            </CardBody>
          </Card>
        )}
      </div>
    </>
  );
}
