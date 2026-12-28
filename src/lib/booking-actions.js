// Which buttons to show for a booking. Mirrors the server rules in server/modules/consultations.js, which
// remain the authority.
export function bookingActions(b, side, now) {
  const isClient = side === "CLIENT";
  const started = b.startsAt && new Date(b.startsAt) <= now;
  const open = b.status === "PENDING" || b.status === "ACCEPTED";
  if (!open) return [];
  const out = [];
  if (b.proposedBy && b.proposedBy !== side)
    out.push(
      { action: "ACCEPT_TIME", label: "Accept new time", primary: true },
      { action: "DECLINE_TIME", label: "Decline new time", form: true, confirmLabel: "Decline new time" },
    );
  if (!isClient && b.status === "PENDING") {
    if (!started) out.push({ action: "ACCEPT", label: "Accept", primary: true });
    out.push({ action: "DECLINE", label: "Decline", form: true, confirmLabel: "Decline request" });
  }
  if (!isClient && b.status === "ACCEPTED" && (started || !b.startsAt))
    out.push({ action: "COMPLETE", label: "Mark complete", primary: true });
  if (!isClient && b.status === "ACCEPTED" && started)
    out.push({ action: "NO_SHOW", label: "Client missed it" });
  if (!(b.status === "ACCEPTED" && started))
    out.push({
      action: "PROPOSE_TIME",
      label: !b.startsAt
        ? "Suggest a time"
        : isClient && b.status === "PENDING"
          ? "Change time"
          : isClient
            ? "Reschedule"
            : "Suggest another time",
      form: true,
      confirmLabel: isClient && b.status === "PENDING" ? "Change time" : "Send suggestion",
    });
  if (isClient ? !(b.status === "ACCEPTED" && started) : b.status === "ACCEPTED" && !started)
    out.push({
      action: "CANCEL",
      label: b.status === "PENDING" ? "Cancel request" : "Cancel booking",
      form: true,
      confirmLabel: b.status === "PENDING" ? "Cancel request" : "Cancel booking",
    });
  return out;
}
