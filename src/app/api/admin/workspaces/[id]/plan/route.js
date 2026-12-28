import { z } from "zod";
import { adminOnly } from "@/server/guards";
import { parseJson } from "@/server/api";
import { assignPlan, planAssign } from "@/server/modules/subscriptions";

// Give a practice a plan without charging for it
export const PUT = adminOnly(async ({ actor, request, params }) =>
  Response.json(await assignPlan(actor, z.uuid().parse(params.id), await parseJson(request, planAssign))),
);
