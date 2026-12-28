import { NotificationsPage } from "@/app/_components/NotificationsPage";
import { requireClient } from "@/server/page-session";

export const metadata = { title: "Notifications" };

export default async function Page({ searchParams }) {
  const [{ user }, sp] = await Promise.all([requireClient(), searchParams]);
  return <NotificationsPage user={user} base="/client" sp={sp} />;
}
