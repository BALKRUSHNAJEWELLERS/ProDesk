// Notification categories and reminder choices, shared by the settings form and the server.
export const CATEGORIES = [
  ["bookings", "Appointments and consultations", "New bookings, confirmations, new times and cancellations"],
  ["reminders", "Reminders", "Upcoming appointments, and work or documents that are due"],
  ["messages", "Messages", "New messages. The text itself is never included"],
  ["documents", "Documents", "Requests, uploads, reviews and comments"],
  ["tasks", "Tasks", "Assigned and completed work"],
  ["other", "Everything else", "Verification, service requests and enquiries"],
];
export const CATEGORY_IDS = CATEGORIES.map(([id]) => id);

const BY_PREFIX = {
  appointment: "bookings",
  consultation: "bookings",
  reminder: "reminders",
  message: "messages",
  document: "documents",
  task: "tasks",
};
/** "appointment.moved" -> "bookings" */
export const categoryOf = (type) => BY_PREFIX[String(type).split(".")[0]] ?? "other";

export const REMINDER_CHOICES = [
  [1440, "1 day before"],
  [180, "3 hours before"],
  [60, "1 hour before"],
  [15, "15 minutes before"],
];
export const DEFAULT_REMINDERS = [1440, 60];

const MIN = 60_000;
/**
 * Which reminder (minutes before the start) should go out now, or null. Only the closest one counts, so a
 * runner that was stopped for a while does not send several at once. Nothing is sent for a lead time that had
 * already passed when the time was agreed, or that is long overdue.
 */
export function dueReminder({ startsAt, timeSetAt, leads }, now) {
  if (+startsAt <= +now) return null;
  const lead = [...leads].sort((a, b) => a - b).find((m) => +startsAt - m * MIN <= +now);
  if (lead === undefined) return null;
  const at = +startsAt - lead * MIN;
  return +timeSetAt <= at && +now - at <= (lead / 2) * MIN ? lead : null;
}
