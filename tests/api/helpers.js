import { outbox } from "@/server/mail";
import { db } from "@/server/db";
import { hashPassword } from "@/server/auth/password";
import * as register from "@/app/api/auth/register/route";
import * as login from "@/app/api/auth/login/route";
import * as verify from "@/app/api/auth/verify-email/route";
import * as files from "@/app/api/files/route";
import * as complete from "@/app/api/files/[id]/complete/route";
import * as local from "@/app/api/storage/local/route";
import * as verification from "@/app/api/professionals/me/verification/route";
import * as profileMe from "@/app/api/professionals/me/route";
import * as adminVerifications from "@/app/api/admin/verifications/route";
import * as adminVerification from "@/app/api/admin/verifications/[id]/route";

process.env.SESSION_SECRET ??= "x".repeat(40);
process.env.APP_URL ??= "http://localhost:3000";
process.env.STORAGE_LOCAL_DIR = process.env.STORAGE_LOCAL_DIR || ".storage-test";

export const PASSWORD = "correct-horse-battery-staple";
export const uniq = () => Math.random().toString(36).slice(2, 10);
const randIp = () =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

/** Invoke a route handler exactly as Next would, without an HTTP server. */
export async function call(
  handler,
  { method = "GET", path = "/api/x", query, body, cookie, ws, params, ip, headers: extra } = {},
) {
  const headers = new Headers({ "x-forwarded-for": ip ?? randIp(), ...extra });
  if (cookie) headers.set("cookie", cookie);
  if (ws) headers.set("x-workspace-id", ws);
  const raw =
    body === undefined
      ? undefined
      : typeof body === "string" || body instanceof Uint8Array
        ? body
        : JSON.stringify(body);
  const url = `http://localhost:3000${path}${query ? `?${new URLSearchParams(query)}` : ""}`;
  const res = await handler(new Request(url, { method, headers, body: raw }), {
    params: Promise.resolve(params ?? {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  return { status: res.status, json, text, headers: res.headers };
}

export const cookieFrom = (res) => res.headers.get("set-cookie")?.split(";")[0];
const tokenFor = (email, kind) => {
  const mail = [...outbox].reverse().find((m) => m.to === email && m.text.includes(kind));
  return mail?.text.match(new RegExp(`${kind}\\?token=([\\w-]+)`))?.[1];
};
export const mailToken = tokenFor;

/** Register, verify email and log in. Returns credentials + session cookie. */
export async function signUp({ accountType = "CLIENT", name = "Test User", workspaceName } = {}) {
  const email = `t-${uniq()}@example.com`;
  const r = await call(register.POST, {
    method: "POST",
    path: "/api/auth/register",
    body: {
      email,
      password: PASSWORD,
      name,
      accountType,
      workspaceName,
      acceptTerms: true,
      phone: "9876543210",
      city: "Ahmedabad",
      ...(accountType !== "CLIENT" && {
        qualifications: ["B.Com"],
        experienceYears: 5,
        registrationBody: "ICAI",
        registrationNumber: "REG-12345",
      }),
    },
  });
  if (r.status !== 201) throw new Error(`register failed ${r.status} ${r.text}`);
  const v = await call(verify.POST, { method: "POST", body: { token: tokenFor(email, "verify-email") } });
  if (v.status !== 200) throw new Error(`verify failed ${v.text}`);
  const l = await call(login.POST, { method: "POST", body: { email, password: PASSWORD } });
  return { email, userId: v.json.user.id, cookie: cookieFrom(l) };
}

export async function makeAdmin() {
  const email = `admin-${uniq()}@example.com`;
  await db().user.create({
    data: {
      email,
      name: "Admin",
      passwordHash: await hashPassword(PASSWORD),
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
    },
  });
  const l = await call(login.POST, { method: "POST", body: { email, password: PASSWORD } });
  return { email, cookie: cookieFrom(l) };
}

export const PDF = (extra = "") => Buffer.from(`%PDF-1.4\n% test ${extra}\n%%EOF`);

/** Full 3-step upload: request URL, PUT bytes to storage, complete. */
export async function uploadFile(
  cookie,
  { purpose = "document", bytes = PDF(uniq()), mimeType = "application/pdf", filename = "file.pdf", ws } = {},
) {
  const created = await call(files.POST, {
    method: "POST",
    cookie,
    ws,
    body: { filename, mimeType, size: bytes.length, purpose },
  });
  if (created.status !== 201) throw new Error(`upload init failed ${created.status} ${created.text}`);
  const { file, upload } = created.json;
  const put = await local.PUT(
    new Request(upload.url, { method: "PUT", headers: upload.headers, body: bytes }),
  );
  if (put.status !== 200) throw new Error(`PUT failed ${put.status}`);
  const done = await call(complete.POST, { method: "POST", cookie, params: { id: file.id } });
  return { file, done };
}

/** A professional whose profile is verified, approved by an admin and publicly listed. */
export async function makeListedPro(
  admin,
  { accountType = "CHARTERED_ACCOUNTANT", name = "Pro Person" } = {},
) {
  const pro = await signUp({ accountType, name });
  const { file } = await uploadFile(pro.cookie, { purpose: "verification" });
  const sub = await call(verification.POST, {
    method: "POST",
    cookie: pro.cookie,
    body: { registrationBody: "ICAI", registrationNumber: "123456", fileIds: [file.id] },
  });
  if (sub.status !== 201) throw new Error(`verification submit failed ${sub.text}`);
  const dec = await call(adminVerification.PATCH, {
    method: "PATCH",
    cookie: admin.cookie,
    params: { id: sub.json.verification.id },
    body: { decision: "APPROVE", checks: ["QUALIFICATIONS", "REGISTRATION", "DOCUMENTS"] },
  });
  if (dec.status !== 200) throw new Error(`approve failed ${dec.text}`);
  const prof = await call(profileMe.PATCH, {
    method: "PATCH",
    cookie: pro.cookie,
    body: { isListed: true, city: "Ahmedabad", headline: "Practice" },
  });
  if (prof.status !== 200) throw new Error(`list failed ${prof.text}`);
  const me = await call(profileMe.GET, { cookie: pro.cookie });
  const workspaceId = me.json.profile.workspaceId;
  return { ...pro, workspaceId, slug: me.json.profile.slug, verificationId: sub.json.verification.id };
}
export { adminVerifications };
