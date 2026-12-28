import { authed } from "@/server/guards";
import { pageParams } from "@/server/api";
import { listOwnRequests } from "@/server/modules/portal-documents";

export const GET = authed(async ({ actor, request }) =>
  Response.json(await listOwnRequests(actor, pageParams(request))),
);
