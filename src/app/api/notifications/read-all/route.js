import { authed } from "@/server/guards";
import { markAllRead } from "@/server/modules/notifications";

export const POST = authed(async ({ actor }) => Response.json({ updated: (await markAllRead(actor)).count }));
