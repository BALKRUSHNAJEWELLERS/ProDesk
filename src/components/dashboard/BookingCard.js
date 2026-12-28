import { CalendarClock, MapPin, Video } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "./StatusBadge";
import { BookingActions } from "./BookingActions";
import { ApiForm } from "./ApiForm";
import { bookingActions } from "@/lib/booking-actions";
import { fmtDate, fmtDateTime, formatFee, MODES } from "@/lib/format";

/** One consultation, as seen by either side. `who` is the other party (name, link or text under it). */
export function BookingCard({ booking: b, side, who, endpoint, slug, workspaceId, now }) {
  const isClient = side === "CLIENT";
  const mineProposed = b.proposedBy === side;
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {who}
          <p className="text-sm text-ink-500">
            {b.service ?? "General enquiry"} · sent {fmtDate(b.createdAt)}
          </p>
        </div>
        <StatusBadge status={b.status} />
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5 font-medium text-navy-900">
          <CalendarClock className="size-4 text-royal-600" aria-hidden />
          {b.startsAt
            ? `${b.status === "PENDING" ? "Requested: " : ""}${fmtDateTime(b.startsAt)}`
            : "Time to be agreed"}
        </span>
        <span className="text-ink-500">{MODES[b.mode]}</span>
        {b.feeQuoted != null && (
          <span className="text-ink-500">{formatFee(b.feeQuoted, { prefix: "Fee from " })} (indicative)</span>
        )}
      </div>
      {b.proposedStartsAt && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-ink-900">
          {mineProposed
            ? `You suggested ${fmtDateTime(b.proposedStartsAt)}. Waiting for ${isClient ? "the professional" : "the client"} to answer.`
            : `${isClient ? "The professional" : "The client"} suggests ${fmtDateTime(b.proposedStartsAt)}.`}
          {b.status === "ACCEPTED" && b.startsAt && " The current time stays booked until then."}
        </p>
      )}
      {b.message && <p className="whitespace-pre-line break-words text-sm text-ink-700">{b.message}</p>}
      {b.responseNote && (
        <p className="text-sm text-ink-700">
          <span className="font-medium">Note:</span> {b.responseNote}
        </p>
      )}
      {b.meetingLink && (
        <a
          href={b.meetingLink}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm text-royal-700 hover:underline"
        >
          <Video className="size-4" aria-hidden /> Join meeting
        </a>
      )}
      {b.location && (
        <p className="flex items-center gap-1.5 text-sm text-ink-700">
          <MapPin className="size-4" aria-hidden /> {b.location}
        </p>
      )}
      {!isClient && b.status === "ACCEPTED" && b.appointmentId && (
        <details className="rounded-lg border border-ink-200">
          <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-royal-700">
            {b.meetingLink || b.location ? "Change meeting details" : "Add meeting link or place"}
          </summary>
          <div className="border-t border-ink-100 p-4">
            <ApiForm
              endpoint={`/api/appointments/${b.appointmentId}`}
              method="PATCH"
              workspaceId={workspaceId}
              submitLabel="Save details"
              successMessage="Saved. The client can see these details."
              fields={[
                {
                  name: "meetingLink",
                  label: "Meeting link (https)",
                  type: "url",
                  nullable: true,
                  value: b.meetingLink,
                },
                { name: "location", label: "Place", nullable: true, value: b.location },
              ]}
            />
          </div>
        </details>
      )}
      <BookingActions
        endpoint={endpoint}
        actions={bookingActions(b, side, now)}
        side={side}
        slug={slug}
        workspaceId={workspaceId}
      />
    </Card>
  );
}
