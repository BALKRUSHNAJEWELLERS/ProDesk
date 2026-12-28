import { adminOnly } from "@/server/guards";
import { billingEnabled } from "@/server/billing";
import { listPlans } from "@/server/modules/subscriptions";

export const GET = adminOnly(async () =>
  Response.json({ items: await listPlans(), billingEnabled: billingEnabled() }),
);
