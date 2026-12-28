// Minimal iCalendar (RFC 5545) file for one appointment, importable into Google, Outlook and Apple calendars.
const stamp = (d) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, "");
const esc = (s) =>
  String(s)
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n|\r/g, "\\n")
    .replace(/([,;])/g, "\\$1");

/** Lines may be at most 75 bytes; longer ones continue on a line that starts with a space. */
function fold(line) {
  const out = [];
  let cur = "",
    bytes = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (bytes + n > 74) {
      out.push(cur);
      cur = " ";
      bytes = 1;
    }
    cur += ch;
    bytes += n;
  }
  return [...out, cur].join("\r\n");
}

export function buildIcs({ uid, title, startsAt, endsAt, location, url, description, updatedAt, cancelled }) {
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Appointments//EN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${esc(uid)}`,
      `DTSTAMP:${stamp(updatedAt)}`,
      `DTSTART:${stamp(startsAt)}`,
      `DTEND:${stamp(endsAt)}`,
      `SUMMARY:${esc(title)}`,
      location && `LOCATION:${esc(location)}`,
      description && `DESCRIPTION:${esc(description)}`,
      url && `URL:${String(url).replace(/[\r\n]/g, "")}`,
      `STATUS:${cancelled ? "CANCELLED" : "CONFIRMED"}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .filter(Boolean)
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}
