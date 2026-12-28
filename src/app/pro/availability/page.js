import { PageHeader } from "@/components/ui/Extras";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { AvailabilityEditor } from "@/components/dashboard/AvailabilityEditor";
import { TimeOff } from "@/components/dashboard/TimeOff";
import { requirePro } from "@/server/page-session";
import { getAvailability, listTimeOff } from "@/server/modules/availability";

export const metadata = { title: "Availability" };

export default async function Page() {
  const ctx = await requirePro();
  const [availability, timeOff] = await Promise.all([getAvailability(ctx.user.id), listTimeOff(ctx.user.id)]);
  return (
    <>
      <PageHeader
        title="Availability"
        description="Clients can request any open slot inside your weekly hours. Time off and appointments already in your calendar are left out automatically."
      />
      <div className="grid max-w-3xl grid-cols-1 gap-6">
        <Card>
          <CardHeader
            title="Weekly hours"
            description="India Standard Time. Clients need to book at least 2 hours ahead."
          />
          <CardBody>
            <AvailabilityEditor initial={availability} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Time off"
            description="Holidays, leave or part of a day. Nobody can book these times. Existing appointments stay."
          />
          <CardBody>
            <TimeOff items={timeOff} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
