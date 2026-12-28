import { redirect } from "next/navigation";
import { currentSession, homeFor } from "@/server/page-session";

// Areas that exist for clients and professionals alike; also the shortcuts of the installed app
const AREAS = new Set(["appointments", "documents", "notifications", "messages", "settings"]);

/** Where the installed app starts: the person's own dashboard, or the login page. */
export async function GET(request) {
  const session = await currentSession();
  if (!session) redirect("/login");
  const home = homeFor(session.user);
  const to = new URL(request.url).searchParams.get("to");
  redirect(home !== "/admin" && AREAS.has(to) ? `${home}/${to}` : home);
}
