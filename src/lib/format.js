import { professions } from "@/config/site";

export const professionLabel = (id) => professions.find((p) => p.id === id)?.label ?? "Professional";

/** "From ₹1,500" for a published fee, null when no fee is published (e.g. advocates, or not set). */
export function formatFee(amount, { prefix = "From " } = {}) {
  if (amount == null) return null;
  return `${prefix}₹${new Intl.NumberFormat("en-IN").format(amount)}`;
}

export const formatLocation = (p) => [p.city, p.state].filter(Boolean).join(", ");

/** Plain-text excerpt for meta descriptions (<=160 chars, no mid-word cut). */
export function excerpt(text, max = 155) {
  const t = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

const TZ = "Asia/Kolkata";
export const fmtDate = (d) =>
  d ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: TZ }).format(new Date(d)) : "";
export const fmtDateTime = (d) =>
  d
    ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: TZ }).format(
        new Date(d),
      )
    : "";
export const fmtBytes = (n) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
export const fmtTime = (d) =>
  new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: TZ }).format(new Date(d));
export const fmtDay = (d) =>
  new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: TZ }).format(
    new Date(d),
  );
export const MODES = { VIDEO: "Video", PHONE: "Phone", IN_PERSON: "In person" };
export const roleLabel = (role) =>
  ({ CLIENT: "Client", SUPER_ADMIN: "Administrator" })[role] ?? professionLabel(role);
/** "admin.user_suspended" -> "User suspended", for audit entries. */
export const actionLabel = (action) => {
  const t = action.replace(/^admin\./, "").replace(/[._]/g, " ");
  return t[0].toUpperCase() + t.slice(1);
};
