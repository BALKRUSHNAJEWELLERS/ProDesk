import { NotificationsPage } from "@/app/_components/NotificationsPage";
import { requirePro } from "@/server/page-session";

export const metadata = { title: "Notifications" };

export default async function Page({ searchParams }) {
  const [{ user }, sp] = await Promise.all([requirePro(), searchParams]);
  return <NotificationsPage user={user} base="/pro" sp={sp} />;
}
