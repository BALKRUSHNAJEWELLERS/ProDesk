import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ApiForm } from "@/components/dashboard/ApiForm";
import { AppointmentList } from "@/components/appointments/AppointmentList";
import { newAppointmentFields } from "@/components/appointments/appointment-fields";
import { listAppointments } from "@/server/modules/appointments";
import { listAssignees } from "@/server/modules/workspaces";
import { can } from "@/server/policy";
import { now } from "@/lib/dates";

export async function AppointmentsTab({ ctx, client }) {
  const at = now();
  const f = { clientRecordId: client.id };
  const [upcoming, past, members] = await Promise.all([
    listAppointments(ctx, { ...f, status: "SCHEDULED", endsAfter: at }, { limit: 100 }),
    listAppointments(ctx, { ...f, closedBefore: at, newestFirst: true }, { limit: 50 }),
    listAssignees(ctx),
  ]);
  const list = { showClient: false, showMember: members.length > 1 };
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        <AppointmentList
          {...list}
          title="Upcoming"
          rows={upcoming.items}
          empty={{ title: "Nothing scheduled", text: "New appointments appear here." }}
        />
        {past.items.length > 0 && <AppointmentList {...list} title="Past and cancelled" rows={past.items} />}
      </div>
      {can(ctx.role, "appointments:write") && (
        <Card className="self-start">
          <CardHeader title="New appointment" description="Times are India Standard Time." />
          <CardBody>
            <ApiForm
              endpoint="/api/appointments"
              workspaceId={ctx.workspaceId}
              submitLabel="Schedule"
              successMessage="Scheduled"
              resetOnSuccess
              extra={{ clientRecordId: client.id }}
              fields={newAppointmentFields({
                members: members.map((m) => [m.userId, m.name]),
                meId: ctx.user.id,
              })}
            />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
