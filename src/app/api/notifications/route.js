import { authed } from "@/server/guards";
import { pageParams, parseQuery } from "@/server/api";
import { listNotifications, notificationFilter } from "@/server/modules/notifications";

export const GET = authed(async ({ actor, request }) =>
  Response.json(
    await listNotifications(actor, parseQuery(request, notificationFilter), pageParams(request)),
    { headers: { "Cache-Control": "no-store" } },
  ),
);
