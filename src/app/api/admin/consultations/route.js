import { adminOnly } from "@/server/guards";
import { pageParams } from "@/server/api";
import { listAllConsultations } from "@/server/modules/admin";

export const GET = adminOnly(async ({ request }) =>
  Response.json(await listAllConsultations(pageParams(request))),
);
