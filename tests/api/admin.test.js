import { describe, it, expect, beforeAll } from "vitest";
import { call, makeAdmin, makeListedPro, signUp, uploadFile, uniq } from "./helpers";
import * as users from "@/app/api/admin/users/route";
import * as user from "@/app/api/admin/users/[id]/route";
import * as audits from "@/app/api/admin/audit-logs/route";
import * as verifs from "@/app/api/admin/verifications/route";
import * as verif from "@/app/api/admin/verifications/[id]/route";
import * as verifFile from "@/app/api/admin/verifications/[id]/files/[fileId]/route";
import * as adminCategories from "@/app/api/admin/categories/route";
import * as adminServices from "@/app/api/admin/services/route";
import * as adminConsults from "@/app/api/admin/consultations/route";
import * as directory from "@/app/api/professionals/route";
import * as profile from "@/app/api/professionals/[slug]/route";
import * as profileMe from "@/app/api/professionals/me/route";
import * as verification from "@/app/api/professionals/me/verification/route";
import * as categories from "@/app/api/categories/route";
import * as services from "@/app/api/services/route";
import * as offerings from "@/app/api/workspace/services/route";
import * as offering from "@/app/api/workspace/services/[id]/route";
import * as me from "@/app/api/auth/me/route";
import { db } from "@/server/db";

const run = describe.skipIf(!process.env.RUN_DB_TESTS);

run("administration, verification and directory", () => {
  let admin, pro;
  beforeAll(async () => {
    admin = await makeAdmin();
  });

  it("admin endpoints reject non-admins and anonymous callers", async () => {
    const c = await signUp();
    const p = await signUp({ accountType: "CHARTERED_ACCOUNTANT" });
    for (const h of [users.GET, verifs.GET, audits.GET, adminConsults.GET]) {
      expect((await call(h, { cookie: c.cookie })).status).toBe(403);
      expect((await call(h, { cookie: p.cookie })).status).toBe(403);
      expect((await call(h)).status).toBe(401);
    }
    expect(
      (
        await call(adminCategories.POST, {
          method: "POST",
          cookie: p.cookie,
          body: { slug: "x-cat", name: "X" },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(user.PATCH, {
          method: "PATCH",
          cookie: p.cookie,
          params: { id: c.userId },
          body: { status: "SUSPENDED" },
        })
      ).status,
    ).toBe(403);
    expect(await db().auditLog.count({ where: { actorId: p.userId, action: "authz.deny" } })).toBeGreaterThan(
      0,
    );
  });

  it("unverified professionals are not in the public directory", async () => {
    const p = await signUp({ accountType: "TAX_CONSULTANT", name: `Hidden ${uniq()}` });
    const me = (await call(profileMe.GET, { cookie: p.cookie })).json.profile;
    expect((await call(profile.GET, { params: { slug: me.slug } })).status).toBe(404);
    const list = await call(directory.GET, { query: { q: "Hidden" } });
    expect(list.json.items.find((x) => x.slug === me.slug)).toBeUndefined();
    // and cannot opt in to listing before approval
    expect(
      (await call(profileMe.PATCH, { method: "PATCH", cookie: p.cookie, body: { isListed: true } })).status,
    ).toBe(400);
  });

  it("verification: submit, request info, resubmit, approve, then list", async () => {
    pro = await signUp({ accountType: "COMPANY_SECRETARY", name: "CS Person" });
    const { file } = await uploadFile(pro.cookie, { purpose: "verification" });
    const sub = await call(verification.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { registrationBody: "ICSI", registrationNumber: "A12345", fileIds: [file.id] },
    });
    expect(sub.status).toBe(201);
    expect(
      (
        await call(verification.POST, {
          method: "POST",
          cookie: pro.cookie,
          body: { registrationBody: "ICSI", registrationNumber: "A12345", fileIds: [file.id] },
        })
      ).status,
    ).toBe(409);

    const queue = await call(verifs.GET, { cookie: admin.cookie, query: { status: "PENDING" } });
    expect(queue.json.items.some((s) => s.id === sub.json.verification.id)).toBe(true);

    // admin may view the verification document through a signed, audited URL
    const dl = await call(verifFile.GET, {
      cookie: admin.cookie,
      params: { id: sub.json.verification.id, fileId: file.id },
    });
    expect(dl.status).toBe(200);
    expect(dl.json.expiresInSeconds).toBe(60);

    expect(
      (
        await call(verif.PATCH, {
          method: "PATCH",
          cookie: admin.cookie,
          params: { id: sub.json.verification.id },
          body: { decision: "REQUEST_INFO" },
        })
      ).status,
    ).toBe(400); // note required
    expect(
      (
        await call(verif.PATCH, {
          method: "PATCH",
          cookie: admin.cookie,
          params: { id: sub.json.verification.id },
          body: { decision: "REQUEST_INFO", note: "Photo ID unreadable" },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(verif.PATCH, {
          method: "PATCH",
          cookie: admin.cookie,
          params: { id: sub.json.verification.id },
          body: { decision: "APPROVE", checks: ["QUALIFICATIONS", "REGISTRATION", "DOCUMENTS"] },
        })
      ).status,
    ).toBe(400); // no longer pending

    const again = await uploadFile(pro.cookie, { purpose: "verification" });
    const sub2 = await call(verification.POST, {
      method: "POST",
      cookie: pro.cookie,
      body: { registrationBody: "ICSI", registrationNumber: "A12345", fileIds: [again.file.id] },
    });
    expect(sub2.status).toBe(201);
    expect(
      (
        await call(verif.PATCH, {
          method: "PATCH",
          cookie: admin.cookie,
          params: { id: sub2.json.verification.id },
          body: { decision: "APPROVE", checks: ["QUALIFICATIONS", "REGISTRATION", "DOCUMENTS"] },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(profileMe.PATCH, {
          method: "PATCH",
          cookie: pro.cookie,
          body: { isListed: true, city: "Surat", headline: "Company secretary", feeFrom: 2500 },
        })
      ).status,
    ).toBe(200);

    const slug = (await call(profileMe.GET, { cookie: pro.cookie })).json.profile.slug;
    const pub = await call(profile.GET, { params: { slug } });
    expect(pub.status).toBe(200);
    expect(pub.json.professional.feeFrom).toBe(2500);
    expect(JSON.stringify(pub.json)).not.toMatch(/email|passwordHash|userId|workspaceId/i); // public fields only
    expect(
      (await call(directory.GET, { query: { city: "surat" } })).json.items.some((x) => x.slug === slug),
    ).toBe(true);
    expect((await call(me.GET, { cookie: pro.cookie })).json.user.email).toBe(pro.email);
  });

  it("verification documents must be the caller's own, finished, unused uploads", async () => {
    const p = await signUp({ accountType: "ADVOCATE" });
    const q = await signUp({ accountType: "ADVOCATE" });
    const mine = await uploadFile(p.cookie, { purpose: "verification" });
    const res = await call(verification.POST, {
      method: "POST",
      cookie: q.cookie,
      body: { registrationBody: "BCI", registrationNumber: "G/1/2020", fileIds: [mine.file.id] },
    });
    expect(res.status).toBe(400);
    const wrongPurpose = await uploadFile(p.cookie, { purpose: "document" });
    expect(
      (
        await call(verification.POST, {
          method: "POST",
          cookie: p.cookie,
          body: { registrationBody: "BCI", registrationNumber: "G/1/2020", fileIds: [wrongPurpose.file.id] },
        })
      ).status,
    ).toBe(400);
  });

  it("advocates are listed in informational mode without fees", async () => {
    const adv = await makeListedPro(admin, { accountType: "ADVOCATE", name: "Adv Person" });
    await call(profileMe.PATCH, { method: "PATCH", cookie: adv.cookie, body: { feeFrom: 5000 } });
    const pub = (await call(profile.GET, { params: { slug: adv.slug } })).json.professional;
    expect(pub.listingMode).toBe("INFORMATIONAL");
    expect(pub.feeFrom).toBeNull();
  });

  it("suspending a user revokes their sessions and removes them from the directory", async () => {
    const p = await makeListedPro(admin, { name: "To Suspend" });
    expect((await call(profile.GET, { params: { slug: p.slug } })).status).toBe(200);
    expect(
      (
        await call(user.PATCH, {
          method: "PATCH",
          cookie: admin.cookie,
          params: { id: p.userId },
          body: { status: "SUSPENDED" },
        })
      ).status,
    ).toBe(200);
    expect((await call(me.GET, { cookie: p.cookie })).status).toBe(401);
    expect((await call(profile.GET, { params: { slug: p.slug } })).status).toBe(404);
    expect(
      (
        await call(user.PATCH, {
          method: "PATCH",
          cookie: admin.cookie,
          params: { id: admin.userId ?? "00000000-0000-4000-8000-000000000000" },
          body: { status: "SUSPENDED" },
        })
      ).status,
    ).toBeGreaterThanOrEqual(400);
  });

  it("admin actions appear in the audit log and the log is filterable and paginated", async () => {
    const res = await call(audits.GET, {
      cookie: admin.cookie,
      query: { action: "admin.user_suspended", limit: "1" },
    });
    expect(res.status).toBe(200);
    expect(res.json.items).toHaveLength(1);
    expect(res.json.items[0].action).toBe("admin.user_suspended");
  });

  it("catalogue: admin manages categories and services; workspaces choose offerings", async () => {
    const slug = `cat-${uniq()}`;
    const cat = await call(adminCategories.POST, {
      method: "POST",
      cookie: admin.cookie,
      body: { slug, name: "Test category" },
    });
    expect(cat.status).toBe(201);
    const svc = await call(adminServices.POST, {
      method: "POST",
      cookie: admin.cookie,
      body: { categoryId: cat.json.category.id, slug: `svc-${uniq()}`, name: "GST filing" },
    });
    expect(svc.status).toBe(201);
    expect(
      (
        await call(adminCategories.POST, {
          method: "POST",
          cookie: admin.cookie,
          body: { slug, name: "Dup" },
        })
      ).status,
    ).toBe(409);
    expect((await call(categories.GET)).json.items.some((c) => c.slug === slug)).toBe(true);
    expect((await call(services.GET, { query: { category: slug } })).json.items).toHaveLength(1);

    const p = await signUp({ accountType: "ACCOUNTANT" });
    const add = await call(offerings.POST, {
      method: "POST",
      cookie: p.cookie,
      body: { serviceId: svc.json.service.id, priceFrom: 999 },
    });
    expect(add.status).toBe(201);
    expect(
      (
        await call(offerings.POST, {
          method: "POST",
          cookie: p.cookie,
          body: { serviceId: svc.json.service.id },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(offering.PATCH, {
          method: "PATCH",
          cookie: p.cookie,
          params: { id: add.json.offering.id },
          body: { priceFrom: 1200 },
        })
      ).json.offering.priceFrom,
    ).toBe(1200);
    const other = await signUp({ accountType: "ACCOUNTANT" });
    expect(
      (
        await call(offering.PATCH, {
          method: "PATCH",
          cookie: other.cookie,
          params: { id: add.json.offering.id },
          body: { priceFrom: 1 },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(offering.DELETE, {
          method: "DELETE",
          cookie: p.cookie,
          params: { id: add.json.offering.id },
        })
      ).status,
    ).toBe(204);
  });
});
