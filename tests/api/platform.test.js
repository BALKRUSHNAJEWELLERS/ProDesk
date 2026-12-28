import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, mailToken, makeAdmin, makeListedPro, PASSWORD, signUp, uniq, uploadFile } from "./helpers";
import * as settings from "@/app/api/admin/settings/route";
import * as reports from "@/app/api/admin/reports/route";
import * as user from "@/app/api/admin/users/[id]/route";
import * as professionals from "@/app/api/admin/professionals/route";
import * as adminItr from "@/app/api/admin/itr-enquiries/route";
import * as adminItrOne from "@/app/api/admin/itr-enquiries/[id]/route";
import * as plans from "@/app/api/admin/plans/route";
import * as planOne from "@/app/api/admin/plans/[id]/route";
import * as workspacePlan from "@/app/api/admin/workspaces/[id]/plan/route";
import * as verif from "@/app/api/admin/verifications/[id]/route";
import * as verifFile from "@/app/api/admin/verifications/[id]/files/[fileId]/route";
import * as itr from "@/app/api/itr-enquiries/route";
import * as itrOne from "@/app/api/itr-enquiries/[id]/route";
import * as register from "@/app/api/auth/register/route";
import * as login from "@/app/api/auth/login/route";
import * as me from "@/app/api/auth/me/route";
import * as directory from "@/app/api/professionals/[slug]/route";
import * as profileMe from "@/app/api/professionals/me/route";
import * as verification from "@/app/api/professionals/me/verification/route";
import * as clients from "@/app/api/clients/route";
import * as client from "@/app/api/clients/[id]/route";
import * as files from "@/app/api/files/route";
import * as members from "@/app/api/workspaces/members/route";
import * as subscription from "@/app/api/workspaces/current/subscription/route";
import { db } from "@/server/db";
import { adminOverview } from "@/server/modules/dashboard";
import { getProfessional, getVerification } from "@/server/modules/admin";
import { recordPayment, recordPaymentFailure, sweepSubscriptions } from "@/server/modules/subscriptions";
import { currentPlan } from "@/server/modules/plan-limits";
import { financialYears } from "@/lib/financial-year";

const run = describe.skipIf(!process.env.RUN_DB_TESTS);
const CHECKS = ["QUALIFICATIONS", "REGISTRATION", "DOCUMENTS"];
const DAY = 86400_000;

run("platform administration", () => {
  let admin, pro, savedSettings;
  const as = (who, h, method, o = {}) => call(h[method], { method, cookie: who.cookie, ...o });
  const set = (body) => as(admin, settings, "PATCH", { body });
  const ok = (r, status = 200) => {
    expect(r.status, r.text).toBe(status);
    return r.json;
  };

  beforeAll(async () => {
    savedSettings = await db().platformSetting.findMany();
    await db().platformSetting.deleteMany();
    admin = await makeAdmin();
    pro = await makeListedPro(admin, { name: "Platform Pro" });
  }, 30_000);
  afterAll(async () => {
    await db().platformSetting.deleteMany();
    if (savedSettings.length) await db().platformSetting.createMany({ data: savedSettings });
  });

  it("every new admin endpoint is for administrators only", async () => {
    const c = await signUp();
    const id = pro.userId;
    const endpoints = [
      [settings, "GET"],
      [settings, "PATCH", { clientSignups: false }],
      [reports, "GET"],
      [professionals, "GET"],
      [plans, "GET"],
      [planOne, "PATCH", { maxClients: 1 }],
      [workspacePlan, "PUT", { planId: "firm" }],
      [adminItr, "GET"],
      [adminItrOne, "PATCH", { status: "CLOSED" }],
      [adminItrOne, "DELETE"],
      [user, "GET"],
      [user, "POST", { action: "SIGN_OUT" }],
      [verif, "GET"],
    ];
    for (const [h, method, body] of endpoints)
      for (const who of [c, pro, { cookie: undefined }])
        expect((await as(who, h, method, { params: { id }, body })).status).toBe(who.cookie ? 403 : 401);
    expect(
      (await db().platformSetting.count()) +
        (await db().subscription.count({ where: { workspaceId: pro.workspaceId } })),
    ).toBe(0);
  });

  it("settings: only known ones, saved with an audit entry, defaults for the rest", async () => {
    expect((await set({ whatever: true })).status).toBe(400);
    expect((await set({ clientSignups: "yes" })).status).toBe(400);
    expect((await set({ contactEmail: "nonsense" })).status).toBe(400);
    const r = ok(await set({ contactEmail: "Help@Example.com", contactPhone: "" })).settings;
    expect(r).toMatchObject({
      contactEmail: "help@example.com",
      clientSignups: true,
      enforcePlanLimits: false,
    });
    const entry = await db().auditLog.findFirst({
      where: { action: "admin.settings_update" },
      orderBy: { at: "desc" },
    });
    expect(entry.meta).toEqual({ contactEmail: { from: "", to: "help@example.com" } });
    expect(ok(await set({ contactEmail: "" })).settings.contactEmail).toBe("");
  });

  it("sign-ups can be closed for clients and professionals separately", async () => {
    ok(await set({ professionalSignups: false }));
    const body = {
      email: `t-${uniq()}@example.com`,
      password: PASSWORD,
      name: "Closed Door",
      phone: "9876543210",
      city: "Surat",
      acceptTerms: true,
      accountType: "ACCOUNTANT",
      qualifications: ["B.Com"],
      experienceYears: 2,
    };
    const r = await call(register.POST, { method: "POST", body });
    expect([r.status, r.json.error.code]).toEqual([403, "switched_off"]);
    expect(await db().user.findUnique({ where: { email: body.email } })).toBeNull();
    await signUp(); // clients still can
    ok(await set({ professionalSignups: true }));
    expect((await call(register.POST, { method: "POST", body })).status).toBe(201);
  });

  it("overview and reports count what is there", async () => {
    const before = await adminOverview();
    const p = await signUp({ accountType: "CHARTERED_ACCOUNTANT" });
    const after = await adminOverview();
    expect(after.counts.users - before.counts.users).toBe(1);
    expect(after.counts.pros - before.counts.pros).toBe(1);
    expect(after.counts.verified).toBe(before.counts.verified); // registering is not being verified
    expect(before.counts.verified).toBeGreaterThan(0);
    expect(p.userId).toBeTruthy();

    for (const [days, unit] of [
      [7, "day"],
      [90, "week"],
      [365, "month"],
    ]) {
      const { activity, now } = ok(await as(admin, reports, "GET", { query: { days } }));
      expect(activity.unit).toBe(unit);
      expect(activity.signups.professionals).toBeGreaterThan(0);
      expect(activity.consultations.series.reduce((n, b) => n + b.value, 0)).toBe(
        activity.consultations.total,
      );
      expect(Object.values(now.accounts).reduce((a, b) => a + b, 0)).toBe(after.counts.users);
      // Every request in the period is in a bar, also those of the first, partial week or month
      expect(Object.values(activity.consultations.byStatus).reduce((a, b) => a + b, 0)).toBe(
        activity.consultations.total,
      );
    }
    expect((await as(admin, reports, "GET", { query: { days: 12 } })).status).toBe(400);
  });

  it("users: detail, reset link, sign out, suspend with a reason, reinstate", async () => {
    const u = await signUp();
    const act = (action) => as(admin, user, "POST", { params: { id: u.userId }, body: { action } });
    const d = ok(await as(admin, user, "GET", { params: { id: u.userId } })).user;
    expect(d).toMatchObject({ email: u.email, sessions: 1 });
    expect(JSON.stringify(d)).not.toMatch(/passwordHash|tokenHash/);

    ok(await act("SEND_PASSWORD_RESET"));
    expect(mailToken(u.email, "reset-password")).toBeTruthy();
    expect((await act("RESEND_VERIFICATION")).status).toBe(409); // already verified
    ok(await act("SIGN_OUT"));
    expect((await call(me.GET, { cookie: u.cookie })).status).toBe(401);

    const patch = (body) => as(admin, user, "PATCH", { params: { id: u.userId }, body });
    ok(await patch({ status: "SUSPENDED", reason: "Reported by a client" }));
    expect((await act("SEND_PASSWORD_RESET")).status).toBe(409);
    const { activity } = ok(await as(admin, user, "GET", { params: { id: u.userId } })).user;
    expect(activity.find((a) => a.action === "admin.user_suspended").meta).toEqual({
      reason: "Reported by a client",
    });
    ok(await patch({ status: "ACTIVE" }));
    expect(
      (await call(login.POST, { method: "POST", body: { email: u.email, password: PASSWORD } })).status,
    ).toBe(200);
    // Someone who never confirmed their email does not skip that step by being suspended and reinstated
    await db().user.update({ where: { id: u.userId }, data: { emailVerifiedAt: null } });
    ok(await patch({ status: "SUSPENDED" }));
    expect(ok(await patch({ status: "ACTIVE" })).user.status).toBe("PENDING_VERIFICATION");
    // Administrators are out of reach
    const other = await makeAdmin();
    const { id } = await db().user.findUnique({ where: { email: other.email } });
    expect((await as(admin, user, "POST", { params: { id }, body: { action: "SIGN_OUT" } })).status).toBe(
      400,
    );
  });

  it("verification: checks, history, same number elsewhere, preview, and withdrawing", async () => {
    const number = `M-${uniq()}`;
    const submit = async (who) => {
      const { file } = await uploadFile(who.cookie, { purpose: "verification" });
      const r = await as(who, verification, "POST", {
        body: { registrationBody: "ICAI", registrationNumber: number, fileIds: [file.id] },
      });
      return { id: ok(r, 201).verification.id, fileId: file.id };
    };
    const decide = (id, body) => as(admin, verif, "PATCH", { params: { id }, body });
    const a = await signUp({ accountType: "CHARTERED_ACCOUNTANT", name: "First Claimant" });
    const b = await signUp({ accountType: "CHARTERED_ACCOUNTANT", name: "Second Claimant" });
    const one = await submit(a);
    ok(await decide(one.id, { decision: "REQUEST_INFO", note: "Please add the certificate" }));
    const two = await submit(a);
    await submit(b);

    const s = await getVerification(two.id);
    expect(s.qualifications).toEqual(["B.Com"]);
    expect(s.history.map((h) => [h.id, h.decisionNote])).toEqual([[one.id, "Please add the certificate"]]);
    expect(s.sameNumber.map((x) => x.profile.user.name)).toEqual(["Second Claimant"]);

    const file = { id: two.id, fileId: two.fileId };
    ok(await as(admin, verifFile, "GET", { params: file, query: { preview: "1" } }));
    const seen = await db().auditLog.findFirst({
      where: { resource: `file:${two.fileId}`, action: "file.preview" },
    });
    expect(seen).toBeTruthy();
    expect((await as(admin, verifFile, "GET", { params: { ...file, id: one.id } })).status).toBe(404);

    expect((await decide(two.id, { decision: "APPROVE" })).status).toBe(400);
    expect((await decide(two.id, { decision: "APPROVE", checks: CHECKS.slice(0, 2) })).status).toBe(400);
    expect((await decide(two.id, { decision: "REVOKE", note: "x" })).status).toBe(400); // nothing to withdraw yet
    // Two administrators at the same moment: one decision counts
    const race = await Promise.all([
      decide(two.id, { decision: "APPROVE", checks: CHECKS }),
      decide(two.id, { decision: "REJECT", note: "No" }),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 400]);

    const listed = await makeListedPro(admin, { name: "Lapsed Pro" });
    const get = () => call(directory.GET, { params: { slug: listed.slug } });
    expect((await get()).status).toBe(200);
    expect((await decide(listed.verificationId, { decision: "REVOKE" })).status).toBe(400); // needs a note
    ok(await decide(listed.verificationId, { decision: "REVOKE", note: "Registration lapsed" }));
    expect((await get()).status).toBe(404);
    expect((await as(listed, profileMe, "PATCH", { body: { isListed: true } })).status).toBe(400);
    await submit(listed); // and may apply again
  });

  describe("ITR interest", () => {
    const base = () => ({
      name: "Asha",
      email: `t-${uniq()}@example.com`,
      phone: "98765 43210",
      financialYear: financialYears()[1],
      consent: true,
    });
    const send = async (body) => call(itr.POST, { method: "POST", body });

    it("asks for consent and a real financial year, and stores nothing else", async () => {
      expect((await send({ ...base(), consent: false })).status).toBe(400);
      expect((await send({ ...base(), financialYear: "2001-02" })).status).toBe(400);
      expect((await send({ ...base(), phone: "123" })).status).toBe(400);
      const { id } = ok(await send({ ...base(), pan: "ABCDE1234F" }), 201);
      const row = await db().itrEnquiry.findUnique({ where: { id } });
      expect(row).toMatchObject({ status: "NEW", phone: "+919876543210", workspaceId: null });
      expect(row.consentAt).toBeInstanceOf(Date);
      expect(JSON.stringify(row)).not.toContain("ABCDE1234F");
      ok(await set({ itrInterest: false }));
      expect((await send(base())).status).toBe(403);
      ok(await set({ itrInterest: true }));
    });

    it("an administrator follows up, passes it on once, and can delete it", async () => {
      const body = base();
      const { id } = ok(await send(body), 201);
      const patch = (b) => as(admin, adminItrOne, "PATCH", { params: { id }, body: b });
      ok(await patch({ status: "CONTACTED", adminNote: "Called, prefers evenings" }));
      const find = async (query) => ok(await as(admin, adminItr, "GET", { query })).items;
      expect(await find({ q: body.email })).toMatchObject([{ id, status: "CONTACTED" }]);
      expect(await find({ q: body.email, status: "NEW" })).toEqual([]);

      const unverified = await signUp({ accountType: "ACCOUNTANT" });
      const own = await db().membership.findFirst({ where: { userId: unverified.userId } });
      expect((await patch({ workspaceId: own.workspaceId })).status).toBe(409);
      const adv = await makeListedPro(admin, { accountType: "ADVOCATE", name: "Adv Itr" });
      expect((await patch({ workspaceId: adv.workspaceId })).status).toBe(409); // no leads for advocates
      ok(await patch({ workspaceId: pro.workspaceId }));
      expect((await patch({ workspaceId: pro.workspaceId })).status).toBe(409);
      expect((await patch({ status: "CLOSED" })).status).toBe(409); // now theirs

      const mine = ok(await as(pro, itr, "GET")).items.find((e) => e.id === id);
      expect(mine).toMatchObject({ email: body.email, status: "ASSIGNED" });
      expect(mine).not.toHaveProperty("adminNote");
      ok(await as(pro, itrOne, "PATCH", { params: { id }, body: { status: "CONTACTED" } }));
      expect(
        (await as(unverified, itrOne, "PATCH", { params: { id }, body: { status: "CLOSED" } })).status,
      ).toBe(404);

      expect((await as(admin, adminItrOne, "DELETE", { params: { id } })).status).toBe(204);
      expect(await db().itrEnquiry.findUnique({ where: { id } })).toBeNull();
    });

    it("nobody's details are passed on without their agreement", async () => {
      const row = await db().itrEnquiry.create({
        data: { name: "Old", email: "old@example.com", financialYear: "2024-25" },
      });
      const r = await as(admin, adminItrOne, "PATCH", {
        params: { id: row.id },
        body: { workspaceId: pro.workspaceId },
      });
      expect(r.status).toBe(409);
      await db().itrEnquiry.delete({ where: { id: row.id } });
    });
  });

  describe("plans and limits", () => {
    let owner, ws;
    const addClient = () => as(owner, clients, "POST", { body: { displayName: `C ${uniq()}` } });
    const give = (body, id = ws) => as(admin, workspacePlan, "PUT", { params: { id }, body });
    const planNow = async () => (await currentPlan(ws)).plan.id;
    beforeAll(async () => {
      owner = await signUp({ accountType: "ACCOUNTANT", name: "Plan Owner" });
      ws = (await db().membership.findFirst({ where: { userId: owner.userId } })).workspaceId;
    });

    it("nothing can be bought: there is no payment provider", async () => {
      const s = ok(await as(owner, subscription, "GET"));
      expect(s).toMatchObject({ plan: { id: "free" }, billingEnabled: false });
      const buy = await as(owner, subscription, "POST", { body: { planId: "firm", interval: "MONTHLY" } });
      expect([buy.status, buy.json.error.code]).toEqual([503, "billing_unavailable"]);
      expect((await as(owner, subscription, "PATCH", { body: { action: "CANCEL" } })).status).toBe(503);
      expect(await db().subscription.count({ where: { workspaceId: ws } })).toBe(0);
    });

    it("limits are off until switched on; then they hold, also for two at once", async () => {
      for (let i = 0; i < 4; i++) ok(await addClient(), 201);
      ok(await set({ enforcePlanLimits: true }));
      const race = await Promise.all([addClient(), addClient()]); // one place left
      expect(race.map((r) => r.status).sort()).toEqual([201, 403]);
      expect(race.find((r) => r.status === 403).json.error).toMatchObject({ code: "plan_limit" });

      // Archiving makes room, and restoring needs it
      const [first] = ok(await as(owner, clients, "GET")).items;
      const status = (s) => as(owner, client, "PATCH", { params: { id: first.id }, body: { status: s } });
      ok(await status("ARCHIVED"));
      ok(await addClient(), 201);
      expect((await status("ACTIVE")).status).toBe(403);

      const member = await signUp({ accountType: "ACCOUNTANT" });
      const addMember = () => as(owner, members, "POST", { body: { email: member.email } });
      expect((await addMember()).json.error.code).toBe("plan_limit"); // the free plan is for one person

      const upload = (size) =>
        as(owner, files, "POST", {
          body: { filename: "a.pdf", mimeType: "application/pdf", size, purpose: "document" },
        });
      ok(await upload(1000), 201);
      // One file is at most 25 MB, so 1 GB takes 41 of them; 5000 bytes stay free
      const MB = 1024 ** 2;
      const big = Array.from({ length: 41 }, (_, i) => ({
        workspaceId: ws,
        uploaderId: owner.userId,
        storageKey: `test/${uniq()}-${i}`,
        filename: "big.pdf",
        mimeType: "application/pdf",
        sizeBytes: i ? 25 * MB : 24 * MB - 5000,
        status: "READY",
        purpose: "document",
      }));
      await db().storedFile.createMany({ data: big });
      expect((await upload(10_000)).json.error.code).toBe("plan_limit");

      // A larger plan lifts all three at once
      ok(await give({ planId: "firm", note: "Pilot" }));
      ok(await status("ACTIVE"));
      ok(await addMember(), 201);
      ok(await upload(10_000), 201);
      // Back on the free plan everything stays, but nothing can be added
      ok(await give({ planId: "free" }));
      expect(ok(await as(owner, subscription, "GET")).usage).toMatchObject({
        clients: { used: 6, limit: 5 },
        members: { used: 2, limit: 1 },
      });
      expect((await addClient()).status).toBe(403);
      await db().storedFile.deleteMany({ where: { storageKey: { in: big.map((f) => f.storageKey) } } });
      ok(await set({ enforcePlanLimits: false }));
      ok(await addClient(), 201);
      const events = await db().subscriptionEvent.findMany({
        where: { workspaceId: ws },
        orderBy: { createdAt: "asc" },
      });
      expect(events.map((e) => [e.type, e.previousPlanId, e.planId, e.note])).toEqual([
        ["assigned", "free", "firm", "Pilot"],
        ["removed", "firm", "free", null],
      ]);
    });

    it("only the owner sees plan and usage", async () => {
      const staff = await signUp({ accountType: "ACCOUNTANT" });
      ok(await as(owner, members, "POST", { body: { email: staff.email, role: "MANAGER" } }), 201);
      expect((await call(subscription.GET, { cookie: staff.cookie, ws })).status).toBe(403);
      expect((await call(subscription.GET, { cookie: pro.cookie, ws })).status).toBe(403);
    });

    it("a given plan ends on its last day, with a warning and a notice", async () => {
      expect((await give({ planId: "practice", endsOn: "2020-01-01" })).status).toBe(400);
      expect((await give({ planId: "platinum" })).status).toBe(400);
      expect((await give({ planId: "firm" }, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
      const endsOn = new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10);
      ok(await give({ planId: "practice", endsOn }));
      expect(await planNow()).toBe("practice");
      const told = (type) => db().notification.count({ where: { userId: owner.userId, type } });
      await sweepSubscriptions();
      await sweepSubscriptions();
      expect(await told("billing.ending")).toBe(1);
      await db().subscription.update({
        where: { workspaceId: ws },
        data: { currentPeriodEnd: new Date(Date.now() - 1000) },
      });
      expect(await planNow()).toBe("free"); // at once, not when the job runs
      expect(await sweepSubscriptions()).toBeGreaterThanOrEqual(1);
      await sweepSubscriptions();
      expect(await told("billing.ended")).toBe(1);
      expect((await db().subscription.findUnique({ where: { workspaceId: ws } })).status).toBe("EXPIRED");
    });

    it("payments: start, repeat, renewal, upgrade, failure and end", async () => {
      const sub = `sub_${uniq()}`;
      const paidAt = new Date();
      const pay = (eventId, o = {}) =>
        recordPayment({
          gateway: "test",
          eventId: `${sub}:${eventId}`,
          gatewaySubscriptionId: sub,
          workspaceId: ws,
          planId: "practice",
          interval: "MONTHLY",
          amountPaise: 99900,
          paidAt,
          ...o,
        });
      const start = await pay("e1");
      expect(start).toMatchObject({ planId: "practice", status: "ACTIVE", source: "GATEWAY" });
      expect(await pay("e1")).toBeNull(); // the provider repeats itself
      const renewed = await pay("e2");
      expect(+renewed.currentPeriodStart).toBe(+start.currentPeriodEnd);
      expect(+renewed.currentPeriodEnd).toBeGreaterThan(+start.currentPeriodEnd + 27 * DAY);
      expect((await give({ planId: "free" })).status).toBe(409); // paid for: not ours to take away

      const up = await pay("e3", { planId: "firm", interval: "ANNUAL" });
      expect(await planNow()).toBe("firm");
      expect(+up.currentPeriodStart).toBe(+paidAt);
      expect(+up.currentPeriodEnd - +paidAt).toBeGreaterThan(364 * DAY);

      await recordPaymentFailure({ eventId: `${sub}:f1`, gatewaySubscriptionId: sub });
      await recordPaymentFailure({ eventId: `${sub}:f1`, gatewaySubscriptionId: sub });
      expect((await db().subscription.findUnique({ where: { workspaceId: ws } })).status).toBe("PAST_DUE");
      const ended = (days) =>
        db().subscription.update({
          where: { workspaceId: ws },
          data: { currentPeriodEnd: new Date(Date.now() - days * DAY) },
        });
      await ended(2);
      expect(await planNow()).toBe("firm"); // a few days of grace
      await ended(8);
      expect(await planNow()).toBe("free");
      await sweepSubscriptions();
      const types = await db().subscriptionEvent.findMany({
        where: { workspaceId: ws, gatewayEventId: { startsWith: sub } },
        orderBy: { createdAt: "asc" },
      });
      expect(types.map((t) => t.type)).toEqual(["started", "renewed", "changed", "payment_failed"]);
    });

    it("an administrator edits plans; the free one stays free", async () => {
      const list = ok(await as(admin, plans, "GET"));
      expect(list.items.map((p) => p.id)).toEqual(["free", "practice", "firm", "enterprise"]);
      const before = list.items[1];
      const edit = (id, body) => as(admin, planOne, "PATCH", { params: { id }, body });
      expect(ok(await edit("practice", { monthlyPrice: 1200, maxClients: 50 })).plan).toMatchObject({
        monthlyPaise: 120000,
        annualPaise: before.annualPaise, // not mentioned: unchanged
        maxClients: 50,
      });
      expect((await edit("practice", { monthlyPrice: 0 })).status).toBe(400);
      expect((await edit("free", { monthlyPrice: 100 })).status).toBe(400);
      expect((await edit("free", { isActive: false })).status).toBe(400);
      expect((await edit("gold", { name: "Gold" })).status).toBe(404);
      const { id, monthlyPaise, maxClients } = before;
      await db().plan.update({ where: { id }, data: { monthlyPaise, maxClients } });
      const profile = await db().professionalProfile.findUnique({ where: { workspaceId: ws } });
      expect((await getProfessional(profile.id)).plan.plan.id).toBe("free");
    });
  });
});
