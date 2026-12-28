import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { billingEnabled } from "@/server/billing";
import { planUsage } from "@/server/modules/plan-limits";
import {
  checkoutSchema,
  setCancelled,
  startCheckout,
  subscriptionAction,
} from "@/server/modules/subscriptions";

export const GET = inWorkspace("billing:manage", async ({ ctx }) => {
  const { plan, subscription, usage } = await planUsage(ctx.workspaceId);
  return Response.json({
    plan: { id: plan.id, name: plan.name },
    endsAt: subscription?.planId === plan.id ? subscription.currentPeriodEnd : null,
    usage,
    billingEnabled: billingEnabled(),
  });
});

// Buying and cancelling answer 503 billing_unavailable until a payment provider is configured (server/billing.js)
export const POST = inWorkspace("billing:manage", async ({ ctx, request }) =>
  Response.json(await startCheckout(ctx, await parseJson(request, checkoutSchema))),
);
export const PATCH = inWorkspace("billing:manage", async ({ ctx, request }) => {
  await setCancelled(ctx, (await parseJson(request, subscriptionAction)).action);
  return Response.json({ ok: true });
});
