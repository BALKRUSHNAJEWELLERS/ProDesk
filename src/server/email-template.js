import "server-only";
import { site } from "@/config/site";
import { env } from "./env";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const settingsPath = (link) => `/${link?.split(/[/?#]/)[1] || "client"}/settings#notifications`;

/** The email for one notification. Titles and notes are typed by people, so everything is escaped. */
export function notificationEmail(user, n) {
  const base = new URL(env().APP_URL).origin;
  const open = n.link ? base + n.link : base;
  const settings = base + settingsPath(n.link);
  return {
    to: user.email,
    subject: n.title.replace(/\s+/g, " ").slice(0, 150),
    text: [
      `Hello ${user.name},`,
      n.title + (n.body ? `\n${n.body}` : ""),
      `Open: ${open}`,
      `Choose which emails you receive: ${settings}`,
    ].join("\n\n"),
    html: `<!doctype html><html><body style="margin:0;background:#f3f7fe;font-family:Arial,sans-serif;color:#1a2233">
<div style="max-width:520px;margin:0 auto;padding:24px">
<p style="font-weight:bold;color:#0b1f4b">${esc(site.name)}</p>
<div style="background:#ffffff;border:1px solid #dbe3f0;border-radius:12px;padding:24px">
<p>Hello ${esc(user.name)},</p>
<p style="font-size:17px;font-weight:bold">${esc(n.title)}</p>
${n.body ? `<p style="white-space:pre-line">${esc(n.body)}</p>` : ""}
<p><a href="${esc(open)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">Open ${esc(site.name)}</a></p>
</div>
<p style="font-size:12px;color:#5b6780"><a href="${esc(settings)}" style="color:#5b6780">Choose which emails you receive</a></p>
</div></body></html>`,
  };
}
