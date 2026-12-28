import { describe, it, expect } from "vitest";
import { call, cookieFrom, mailToken, PASSWORD, signUp, uniq } from "./helpers";
import * as register from "@/app/api/auth/register/route";
import * as login from "@/app/api/auth/login/route";
import * as logout from "@/app/api/auth/logout/route";
import * as me from "@/app/api/auth/me/route";
import * as forgot from "@/app/api/auth/forgot-password/route";
import * as reset from "@/app/api/auth/reset-password/route";
import * as clients from "@/app/api/clients/route";
import * as usersMe from "@/app/api/users/me/route";
import * as pw from "@/app/api/users/me/password/route";
import { db } from "@/server/db";

describe.skipIf(!process.env.RUN_DB_TESTS)("authentication", () => {
  it("registers, requires email verification, then logs in", async () => {
    const email = `a-${uniq()}@example.com`;
    const r = await call(register.POST, {
      method: "POST",
      body: {
        email,
        password: PASSWORD,
        name: "Asha",
        acceptTerms: true,
        phone: "98765 43210",
        city: "Pune",
      },
    });
    expect(r.status).toBe(201);
    const l = await call(login.POST, { method: "POST", body: { email, password: PASSWORD } });
    expect(l.status).toBe(200);
    const cookie = cookieFrom(l);
    expect(l.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(l.headers.get("set-cookie")).toMatch(/SameSite=Lax/i);
    // unverified: /me works, but real features are blocked
    expect((await call(me.GET, { cookie })).status).toBe(200);
    const blocked = await call(clients.GET, { cookie });
    expect(blocked.status).toBe(403);
    expect(blocked.json.error.code).toBe("email_not_verified");
    expect(mailToken(email, "verify-email")).toBeTruthy();
  });

  it("never stores plaintext passwords or session tokens", async () => {
    const u = await signUp();
    const row = await db().user.findUnique({ where: { id: u.userId } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    const token = u.cookie.split("=")[1];
    expect(await db().session.findFirst({ where: { tokenHash: token } })).toBeNull();
  });

  it("answers duplicate registration identically (no account enumeration)", async () => {
    const u = await signUp();
    const dup = await call(register.POST, {
      method: "POST",
      body: {
        email: u.email,
        password: PASSWORD,
        name: "Other",
        acceptTerms: true,
        phone: "9876543210",
        city: "Pune",
      },
    });
    expect(dup.status).toBe(201);
    expect(dup.json.message).toBe("Check your email to verify your address.");
  });

  it("rejects weak passwords and missing consent", async () => {
    const weak = await call(register.POST, {
      method: "POST",
      body: { email: `w-${uniq()}@example.com`, password: "short", name: "Wee", acceptTerms: true },
    });
    expect(weak.status).toBe(400);
    const noConsent = await call(register.POST, {
      method: "POST",
      body: { email: `w-${uniq()}@example.com`, password: PASSWORD, name: "Wee" },
    });
    expect(noConsent.status).toBe(400);
  });

  it("gives the same error for unknown email and wrong password", async () => {
    const u = await signUp();
    const a = await call(login.POST, {
      method: "POST",
      body: { email: u.email, password: "wrong-password-123" },
    });
    const b = await call(login.POST, {
      method: "POST",
      body: { email: `nobody-${uniq()}@example.com`, password: "wrong-password-123" },
    });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.json.error.message).toBe(b.json.error.message);
  });

  it("locks the account after repeated failures", async () => {
    const u = await signUp();
    for (let i = 0; i < 5; i++)
      await call(login.POST, { method: "POST", body: { email: u.email, password: "bad-password-1234" } });
    const locked = await call(login.POST, { method: "POST", body: { email: u.email, password: PASSWORD } });
    expect(locked.status).toBe(429);
  });

  it("logout invalidates the session server-side", async () => {
    const u = await signUp();
    expect((await call(me.GET, { cookie: u.cookie })).status).toBe(200);
    await call(logout.POST, { method: "POST", cookie: u.cookie });
    expect((await call(me.GET, { cookie: u.cookie })).status).toBe(401);
  });

  it("rejects cross-origin writes (CSRF)", async () => {
    const u = await signUp();
    const res = await call(usersMe.PATCH, {
      method: "PATCH",
      cookie: u.cookie,
      body: { name: "Evil" },
      headers: { origin: "https://evil.example" },
    });
    expect(res.status).toBe(403);
    const ok = await call(usersMe.PATCH, {
      method: "PATCH",
      cookie: u.cookie,
      body: { name: "Fine" },
      headers: { origin: "http://localhost:3000" },
    });
    expect(ok.status).toBe(200);
  });

  it("password reset is single-use and signs out every session", async () => {
    const u = await signUp();
    const other = await call(login.POST, { method: "POST", body: { email: u.email, password: PASSWORD } });
    await call(forgot.POST, { method: "POST", body: { email: u.email } });
    const token = mailToken(u.email, "reset-password");
    expect(token).toBeTruthy();
    const next = "a-brand-new-passphrase-1";
    expect((await call(reset.POST, { method: "POST", body: { token, password: next } })).status).toBe(200);
    expect(
      (await call(reset.POST, { method: "POST", body: { token, password: "another-passphrase-22" } })).status,
    ).toBe(400);
    expect((await call(me.GET, { cookie: u.cookie })).status).toBe(401);
    expect((await call(me.GET, { cookie: cookieFrom(other) })).status).toBe(401);
    expect(
      (await call(login.POST, { method: "POST", body: { email: u.email, password: next } })).status,
    ).toBe(200);
  });

  it("forgot-password does not reveal whether an email exists", async () => {
    const a = await call(forgot.POST, { method: "POST", body: { email: `nobody-${uniq()}@example.com` } });
    const u = await signUp();
    const b = await call(forgot.POST, { method: "POST", body: { email: u.email } });
    expect(a.status).toBe(200);
    expect(a.json).toEqual(b.json);
  });

  it("changing the password keeps the current session and drops others", async () => {
    const u = await signUp();
    const other = cookieFrom(
      await call(login.POST, { method: "POST", body: { email: u.email, password: PASSWORD } }),
    );
    const res = await call(pw.POST, {
      method: "POST",
      cookie: u.cookie,
      body: { currentPassword: PASSWORD, newPassword: "yet-another-passphrase-3" },
    });
    expect(res.status).toBe(200);
    expect((await call(me.GET, { cookie: u.cookie })).status).toBe(200);
    expect((await call(me.GET, { cookie: other })).status).toBe(401);
  });

  it("suspended users are signed out and cannot log back in", async () => {
    const u = await signUp();
    await db().user.update({ where: { id: u.userId }, data: { status: "SUSPENDED" } });
    expect((await call(me.GET, { cookie: u.cookie })).status).toBe(403);
    expect(
      (await call(login.POST, { method: "POST", body: { email: u.email, password: PASSWORD } })).status,
    ).toBe(403);
  });

  const base = () => ({
    email: `r-${uniq()}@example.com`,
    password: PASSWORD,
    name: "Reg Test",
    acceptTerms: true,
    phone: "9876543210",
    city: "Pune",
  });
  const post = (body) => call(register.POST, { method: "POST", body });

  it("requires a valid Indian mobile and a city", async () => {
    expect((await post({ ...base(), phone: undefined })).status).toBe(400);
    expect((await post({ ...base(), phone: "12345" })).status).toBe(400);
    expect((await post({ ...base(), city: undefined })).status).toBe(400);
    expect((await post({ ...base(), phone: "+91 98765-43210" })).status).toBe(201);
  });

  it("stores mobile and location for clients, and professional details for professionals", async () => {
    const c = base();
    await post(c);
    const client = await db().user.findUnique({
      where: { email: c.email },
      include: { clientProfile: true },
    });
    expect(client.phone).toBe("+919876543210");
    expect(client.clientProfile.city).toBe("Pune");

    const p = {
      ...base(),
      accountType: "CHARTERED_ACCOUNTANT",
      qualifications: ["B.Com", "ACA"],
      experienceYears: 9,
      registrationBody: "ICAI",
      registrationNumber: "123456",
    };
    expect((await post(p)).status).toBe(201);
    const pro = await db().user.findUnique({
      where: { email: p.email },
      include: { professionalProfile: true },
    });
    expect(pro.professionalProfile).toMatchObject({
      city: "Pune",
      experienceYears: 9,
      registrationBody: "ICAI",
      qualifications: ["B.Com", "ACA"],
    });
  });

  it("requires professional fields, and registration details where a regulator issues them", async () => {
    const noQual = await post({ ...base(), accountType: "TAX_CONSULTANT", experienceYears: 3 });
    expect(noQual.status).toBe(400);
    const ca = await post({
      ...base(),
      accountType: "CHARTERED_ACCOUNTANT",
      qualifications: ["ACA"],
      experienceYears: 3,
    });
    expect(ca.status).toBe(400);
    expect(ca.json.error.details.map((d) => d.path)).toContain("registrationNumber");
    const tax = await post({
      ...base(),
      accountType: "TAX_CONSULTANT",
      qualifications: ["B.Com"],
      experienceYears: 3,
    });
    expect(tax.status).toBe(201); // no registration body needed for this category
  });

  it("never allows public admin registration", async () => {
    const r = await post({ ...base(), accountType: "SUPER_ADMIN" });
    expect(r.status).toBe(400);
  });
});
