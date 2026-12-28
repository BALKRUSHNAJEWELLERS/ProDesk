import { adminOnly } from "@/server/guards";
import { pageParams, parseQuery } from "@/server/api";
import { listProfessionals, professionalFilter } from "@/server/modules/admin";

export const GET = adminOnly(async ({ request }) =>
  Response.json(await listProfessionals(parseQuery(request, professionalFilter), pageParams(request))),
);
