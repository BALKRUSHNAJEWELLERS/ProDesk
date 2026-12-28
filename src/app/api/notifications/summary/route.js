import { authed } from "@/server/guards";
import { notificationSummary } from "@/server/modules/notifications";

export const GET = authed(async ({ actor }) =>
  Response.json(await notificationSummary(actor), { headers: { "Cache-Control": "no-store" } }),
);
