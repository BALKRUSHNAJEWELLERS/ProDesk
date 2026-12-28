import { adminOnly } from "@/server/guards";
import { parseJson } from "@/server/api";
import { planPatch, updatePlan } from "@/server/modules/subscriptions";

export const PATCH = adminOnly(async ({ actor, request, params }) =>
  Response.json({ plan: await updatePlan(actor, params.id, await parseJson(request, planPatch)) }),
);
