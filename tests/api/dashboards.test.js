import { describe, it, expect, beforeAll } from "vitest";
import { call, makeAdmin, signUp, uploadFile } from "./helpers";
import * as verifs from "@/app/api/admin/verifications/route";
import * as verif from "@/app/api/admin/verifications/[id]/route";
import * as verification from "@/app/api/professionals/me/verification/route";
import { db } from "@/server/db";
import { adminOverview, clientOverview, latestVerification, proOverview } from "@/server/modules/dashboard";
import { tenantDb } from "@/server/tenant";
import { safeNext, homeForRole } from "@/lib/redirect";

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;

describe("post-login redirect safety", () => {
  it("only accepts same-site relative paths", () => {
    expect(safeNext("/client/documents")).toBe("/client/documents");
    for (const bad of [
      "/\t/evil.example",
      "/\n/evil.example",
      "/a\\\\evil.example",
      "//evil.com",
      "https://evil.com",
      "/\\evil.com",
      "javascript:alert(1)",
      undefined,
      5,
    ])
      expect(safeNext(bad)).toBeNull();
  });
  it("routes each role to its own dashboard", () => {
    expect(homeForRole("CLIENT")).toBe("/client");
    expect(homeForRole("SUPER_ADMIN")).toBe("/admin");
    expect(homeForRole("ACCOUNTANT")).toBe("/pro");
  });
});

run("verification lifecycle and dashboard read models", () => {
  let admin, pro, sub;
  beforeAll(async () => {
    admin = await makeAdmin();
    pro = await signUp({ accountType: "CHARTERED_ACCOUNTANT", name: "Dash Pro" });
  });
  const decide = (id, body) =>
    call(verif.PATCH, { method: "PATCH", cookie: admin.cookie, params: { id }, body });

  it("starts as not submitted, then Pending, Under review, Verified", async () => {
    const profile = await db().professionalProfile.findUnique({ where: { userId: pro.userId } });
    expect(await latestVerification(profile.id)).toBeNull();

    const { file } = await uploadFile(pro.cookie, { purpose: "verification" });
    const r = await call(verification.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { registrationBody: "ICAI", registrationNumber: "REG-1", fileIds: [file.id] },
    });
    expect(r.status).toBe(201);
    sub = r.json.verification;
    expect(sub.status).toBe("PENDING");

    expect((await decide(sub.id, { decision: "START_REVIEW" })).status).toBe(200);
    expect((await latestVerification(profile.id)).status).toBe("UNDER_REVIEW");
    // cannot start twice, and cannot resubmit while under review
    expect((await decide(sub.id, { decision: "START_REVIEW" })).status).toBe(400);
    const again = await uploadFile(pro.cookie, { purpose: "verification" });
    expect(
      (
        await call(verification.POST, {
          method: "POST",
          cookie: pro.cookie,
          body: { registrationBody: "ICAI", registrationNumber: "REG-1", fileIds: [again.file.id] },
        })
      ).status,
    ).toBe(409);

    expect((await decide(sub.id, { decision: "REJECT" })).status).toBe(400); // note required
    expect(
      (await decide(sub.id, { decision: "APPROVE", checks: ["QUALIFICATIONS", "REGISTRATION", "DOCUMENTS"] }))
        .status,
    ).toBe(200);
    expect((await latestVerification(profile.id)).status).toBe("APPROVED");
    const queue = await call(verifs.GET, { cookie: admin.cookie, query: { status: "UNDER_REVIEW" } });
    expect(queue.json.items.some((s) => s.id === sub.id)).toBe(false);
  });

  it("notifies the professional of each decision", async () => {
    const n = await db().notification.findMany({
      where: { userId: pro.userId, type: "verification.decided" },
    });
    expect(n.length).toBeGreaterThanOrEqual(2);
  });

  it("builds each dashboard from real rows", async () => {
    const c = await signUp({ name: "Dash Client" });
    const co = await clientOverview(c.userId);
    expect(co.counts).toEqual({ pendingConsultations: 0, openRequests: 0, upcoming: 0, unread: 0 });

    const profile = await db().professionalProfile.findUnique({ where: { userId: pro.userId } });
    const membership = await db().membership.findFirst({ where: { userId: pro.userId } });
    const ctx = { profile, workspaceId: profile.workspaceId, membership, db: tenantDb(profile.workspaceId) };
    const po = await proOverview(ctx);
    expect(po.verification.status).toBe("APPROVED");
    expect(po.counts.clients).toBe(0);

    const ao = await adminOverview();
    expect(ao.counts.users).toBeGreaterThan(2);
  });
});
