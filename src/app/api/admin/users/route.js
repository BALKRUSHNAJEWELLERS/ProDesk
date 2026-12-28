import { adminOnly } from "@/server/guards";
import { pageParams, parseQuery } from "@/server/api";
import { listUsers, userFilter } from "@/server/modules/admin";

export const GET = adminOnly(async ({ request }) =>
  Response.json(await listUsers(parseQuery(request, userFilter.loose()), pageParams(request))),
);
