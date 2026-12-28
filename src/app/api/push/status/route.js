import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { pushStatus, pushStatusSchema } from "@/server/modules/notifications";

// POST, because a push address is private and must not end up in URLs and logs
export const POST = authed(async ({ actor, request }) =>
  Response.json(await pushStatus(actor, await parseJson(request, pushStatusSchema))),
);
