import { adminOnly } from "@/server/guards";
import { pageParams, parseQuery } from "@/server/api";
import { itrAdminFilter, listEnquiries } from "@/server/modules/itr";

export const GET = adminOnly(async ({ request }) =>
  Response.json(await listEnquiries(parseQuery(request, itrAdminFilter), pageParams(request))),
);
