import Link from "next/link";
import { CalendarCheck, CalendarClock, CalendarPlus, MapPin, Video } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { BookingActions } from "@/components/dashboard/BookingActions";
import { LinkTabs } from "@/components/dashboard/LinkTabs";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireClient } from "@/server/page-session";
import { listOwnAppointments } from "@/server/modules/appointments";
import { now } from "@/lib/dates";
import { fmtDateTime, fmtTime, MODES } from "@/lib/format";

export const metadata = { title: "Appointments" };

const actionsFor = (a) => [
  ...(a.proposedStartsAt ? [{ action: "WITHDRAW_PROPOSAL", label: "Keep the current time" }] : []),
  { action: "PROPOSE_TIME", label: "Ask for another time", form: true, confirmLabel: "Send" },
  { action: "CANCEL", label: "Cancel", form: true, confirmLabel: "Cancel appointment" },
];

export default async function Page({ searchParams }) {
  const [{ user }, sp] = await Promise.all([requireClient(), searchParams]);
  const past = sp.view === "past";
  const cursor = /^[0-9a-f-]{36}$/.test(sp.cursor ?? "") ? sp.cursor : undefined;
  const { items, nextCursor } = await listOwnAppointments({ user }, { limit: 30, cursor }, { past });
  const at = now();
  return (
    <>
      <PageHeader title="Appointments" description="Your meetings. Times are India Standard Time." />
      <LinkTabs
        label="Show"
        active={past ? "past" : "upcoming"}
        items={[
          { id: "upcoming", label: "Upcoming", href: "/client/appointments" },
          { id: "past", label: "Past and cancelled", href: "/client/appointments?view=past" },
        ]}
      />
      {items.length ? (
        <div className="grid max-w-3xl grid-cols-1 gap-4">
          {items.map((a) => (
            <Card key={a.id} className="space-y-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-sans text-base font-semibold [overflow-wrap:anywhere]">
                    {a.consultationId ? "Consultation" : a.title}
                  </h3>
                  <p className="text-sm text-ink-500">with {a.workspace.name}</p>
                </div>
                <StatusBadge status={a.status} />
              </div>
              <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                <span className="inline-flex items-center gap-1.5 font-medium text-navy-900">
                  <CalendarClock className="size-4 text-royal-600" aria-hidden />
                  {fmtDateTime(a.startsAt)} to {fmtTime(a.endsAt)}
                </span>
                <span className="text-ink-500">{MODES[a.mode]}</span>
                {a.location && (
                  <span className="inline-flex items-center gap-1.5 text-ink-700">
                    <MapPin className="size-4" aria-hidden /> {a.location}
                  </span>
                )}
              </p>
              {a.proposedStartsAt && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-ink-900">
                  You asked for {fmtDateTime(a.proposedStartsAt)}. The current time stays booked until this is
                  accepted.
                </p>
              )}
              {a.cancelReason && (
                <p className="whitespace-pre-line text-sm text-ink-700">
                  <span className="font-medium">Reason:</span> {a.cancelReason}
                </p>
              )}
              {!past && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-royal-700">
                  {a.meetingLink && (
                    <a
                      href={a.meetingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 hover:underline"
                    >
                      <Video className="size-4" aria-hidden /> Join meeting
                    </a>
                  )}
                  <a
                    href={`/api/portal/appointments/${a.id}/calendar`}
                    className="inline-flex items-center gap-1.5 hover:underline"
                  >
                    <CalendarPlus className="size-4" aria-hidden /> Add to my calendar
                  </a>
                  {a.consultationId && (
                    <Link href="/client/consultations" className="hover:underline">
                      Change or cancel in Consultations
                    </Link>
                  )}
                </div>
              )}
              {!past && !a.consultationId && a.startsAt > at && (
                <BookingActions
                  endpoint={`/api/portal/appointments/${a.id}`}
                  actions={actionsFor(a)}
                  side="CLIENT"
                  slotsUrl={`/api/portal/appointments/${a.id}/slots`}
                  anyTime
                />
              )}
            </Card>
          ))}
          {nextCursor && (
            <p className="text-right text-sm">
              <Link
                href={`/client/appointments?${new URLSearchParams({ ...(past && { view: "past" }), cursor: nextCursor })}`}
                className="text-royal-700 hover:underline"
              >
                More
              </Link>
            </p>
          )}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={CalendarCheck}
            title={past ? "Nothing here yet" : "No upcoming appointments"}
            text="Request a consultation from a professional's profile to book a time."
            action={!past && <Button href="/professionals">Find a professional</Button>}
          />
        </Card>
      )}
    </>
  );
}
