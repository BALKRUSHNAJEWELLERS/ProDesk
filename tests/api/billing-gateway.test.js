import { beforeAll, describe, expect, it, vi } from "vitest";
import { call, signUp, uniq } from "./helpers";

// What happens once a payment provider exists, with a stand-in for it. The real list of providers is empty.
const fake = vi.hoisted(() => ({
  createCheckout: vi.fn(async () => ({ url: "https://pay.example/checkout" })),
  cancelAtPeriodEnd: vi.fn(async () => {}),
  resume: vi.fn(async () => {}),
  changeAtRenewal: vi.fn(async () => {}),
}));
vi.mock("@/server/billing", () => ({
  gateway: () => fake,
  billingEnabled: () => true,
  requireGateway: () => fake,
}));
import * as subscription from "@/app/api/workspaces/current/subscription/route";
import { db } from "@/server/db";
import { recordPayment } from "@/server/modules/subscriptions";

describe.skipIf(!process.env.RUN_DB_TESTS)("buying a plan, with a stand-in payment provider", () => {
  let owner, workspaceId, before;
  const buy = (planId, interval = "MONTHLY") =>
    call(subscription.POST, { method: "POST", cookie: owner.cookie, body: { planId, interval } });
  const row = () => db().subscription.findUnique({ where: { workspaceId } });
  beforeAll(async () => {
    owner = await signUp({ accountType: "ACCOUNTANT" });
    ({ workspaceId } = await db().membership.findFirst({ where: { userId: owner.userId } }));
    before = await db().plan.findMany();
  });

  it("no price, no sale; checkout alone gives nothing; changes to less wait for the renewal", async () => {
    try {
      await db().plan.updateMany({ data: { monthlyPaise: null, annualPaise: null } });
      expect((await buy("practice")).status).toBe(400);
      await db().plan.updateMany({ where: { id: { not: "free" } }, data: { monthlyPaise: 100000 } });
      expect((await buy("free")).status).toBe(400);
      expect((await buy("practice", "ANNUAL")).status).toBe(400); // only a monthly price is set

      expect((await buy("firm")).json.url).toContain("pay.example");
      expect(await row()).toBeNull(); // nothing starts before the money arrives

      const sub = `sub_${uniq()}`;
      await recordPayment({
        gateway: "test",
        eventId: `${sub}:1`,
        gatewaySubscriptionId: sub,
        workspaceId,
        planId: "firm",
        interval: "MONTHLY",
        amountPaise: 100000,
        paidAt: new Date(),
      });
      expect((await buy("firm")).status).toBe(409);
      const down = await buy("practice");
      expect(down.json.scheduledFor).toBeTruthy();
      expect(await row()).toMatchObject({ planId: "firm", scheduledPlanId: "practice" });
      expect(fake.changeAtRenewal).toHaveBeenCalledOnce();

      const act = (action) =>
        call(subscription.PATCH, { method: "PATCH", cookie: owner.cookie, body: { action } });
      expect((await act("CANCEL")).status).toBe(200);
      expect(await row()).toMatchObject({ cancelAtPeriodEnd: true, scheduledPlanId: null, planId: "firm" });
      expect((await act("RESUME")).status).toBe(200);
      expect((await row()).cancelAtPeriodEnd).toBe(false);
    } finally {
      for (const { id, ...data } of before) await db().plan.update({ where: { id }, data });
    }
  });
});
