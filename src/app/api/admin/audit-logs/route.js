import { adminOnly } from "@/server/guards";
import { pageParams, parseQuery } from "@/server/api";
import { auditFilter, listAudit } from "@/server/modules/admin";

export const GET = adminOnly(async ({ request }) =>
  Response.json(await listAudit(parseQuery(request, auditFilter.loose()), pageParams(request))),
);
