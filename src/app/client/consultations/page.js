import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { BookingCard } from "@/components/dashboard/BookingCard";
import { requireClient } from "@/server/page-session";
import { listOwnConsultations } from "@/server/modules/consultations";
import { now } from "@/lib/dates";
import { professionLabel } from "@/lib/format";

export const metadata = { title: "Consultations" };

export default async function Page() {
  const { user } = await requireClient();
  const { items } = await listOwnConsultations({ user }, {}, { limit: 50 });
  const at = now();
  return (
    <>
      <PageHeader
        title="Consultations"
        description="Your booking requests and their status. A time is booked once the professional accepts."
        actions={<Button href="/professionals">New request</Button>}
      />
      {items.length ? (
        <div className="grid max-w-3xl grid-cols-1 gap-4">
          {items.map((b) => (
            <BookingCard
              key={b.id}
              booking={b}
              side="CLIENT"
              slug={b.professional?.slug}
              endpoint={`/api/consultations/${b.id}`}
              now={at}
              who={
                <>
                  <h3 className="font-sans text-base font-semibold">
                    {b.professional ? (
                      <Link
                        href={`/professionals/${b.professional.slug}`}
                        className="text-royal-700 hover:underline"
                      >
                        {b.professional.name}
                      </Link>
                    ) : (
                      "Professional"
                    )}
                  </h3>
                  {b.professional && (
                    <p className="text-sm text-ink-500">{professionLabel(b.professional.profession)}</p>
                  )}
                </>
              }
            />
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={MessagesSquare}
            title="No consultation requests"
            text="Open a professional's profile, pick a time and request a consultation."
            action={<Button href="/professionals">Find a professional</Button>}
          />
        </Card>
      )}
    </>
  );
}
