import "server-only";
import { AppError } from "./errors";
import { env } from "./env";

/**
 * Payment providers. EMPTY ON PURPOSE: no provider has been chosen, set up or tested, so nothing can be sold.
 *
 * To add one, write an adapter with these functions, register it here and add its name to BILLING_PROVIDER in
 * env.js. docs/06-decisions.md lists what has to be tested before it goes live.
 *
 *   ready()                              true when its keys are set
 *   createCheckout({ workspaceId, plan, interval, email, returnUrl }) -> { url }
 *   cancelAtPeriodEnd(gatewaySubscriptionId)
 *   resume(gatewaySubscriptionId)
 *   changeAtRenewal(gatewaySubscriptionId, { plan, interval })
 *   verifyWebhook(request)               -> events for recordPayment()/recordPaymentFailure(), or throws
 */
const GATEWAYS = {};

/** The configured payment provider, or null. Everything that would charge money goes through this. */
export function gateway() {
  const g = GATEWAYS[env().BILLING_PROVIDER ?? "none"];
  return g?.ready() ? g : null;
}
export const billingEnabled = () => gateway() !== null;

export function requireGateway() {
  const g = gateway();
  if (!g) throw new AppError("Paid plans are not on sale yet", { status: 503, code: "billing_unavailable" });
  return g;
}
