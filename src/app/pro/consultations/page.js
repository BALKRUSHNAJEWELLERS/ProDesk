import { Inbox } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { BookingCard } from "@/components/dashboard/BookingCard";
import { requirePro } from "@/server/page-session";
import { listWorkspaceConsultations } from "@/server/modules/consultations";
import { getAvailability } from "@/server/modules/availability";
import { now } from "@/lib/dates";

export const metadata = { title: "Consultations" };

export default async function Page() {
  const ctx = await requirePro();
  const [{ items }, hours] = await Promise.all([
    listWorkspaceConsultations(ctx, {}, { limit: 100 }),
    getAvailability(ctx.user.id),
  ]);
  const at = now();
  return (
    <>
      <PageHeader
        title="Consultations"
        description="Accepting a request adds the client to your list and puts the time in your calendar."
        actions={
          <Button href="/pro/availability" variant="secondary">
            Bookable hours
          </Button>
        }
      />
      {!hours.rules.length && (
        <Card className="mb-4 max-w-3xl p-4 text-sm text-ink-700">
          You have not set any bookable hours, so clients cannot pick a time. They can still send requests,
          and you can suggest a time.
        </Card>
      )}
      {items.length ? (
        <div className="grid max-w-3xl grid-cols-1 gap-4">
          {items.map((b) => (
            <BookingCard
              key={b.id}
              booking={b}
              side="PROFESSIONAL"
              workspaceId={ctx.workspaceId}
              endpoint={`/api/workspace/consultations/${b.id}`}
              now={at}
              who={
                <>
                  <h3 className="font-sans text-base font-semibold">{b.clientUser.name}</h3>
                  {b.clientUser.email && <p className="text-sm text-ink-500">{b.clientUser.email}</p>}
                </>
              }
            />
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={Inbox}
            title="No requests yet"
            text="Requests appear here once your profile is verified and listed."
          />
        </Card>
      )}
    </>
  );
}
