import "server-only";
import { z } from "zod";
import { db } from "../db";
import { env } from "../env";
import { audit } from "../audit";
import { rateLimit } from "../rate-limit";
import { sendMail } from "../mail";
import { AppError, UnauthorizedError, ValidationError } from "../errors";
import { dummyVerify, hashPassword, verifyPassword } from "../auth/password";
import { createSession } from "../auth/session";
import { consumeAuthToken, createAuthToken } from "../auth/tokens";
import { revokeAllSessions } from "../auth/session";
import { slugify } from "./common";
import { requireSetting } from "./settings";
import { PROFESSION_IDS, needsRegistration } from "@/config/site";
import { randomBytes } from "node:crypto";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const password = z.string().min(12, "Use at least 12 characters").max(128);
const name = z.string().trim().min(2).max(100);

// Indian mobile: 10 digits starting 6-9, optional +91 / 91 / 0 prefix. Stored as +91XXXXXXXXXX.
export const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^(\+?91|0)?[6-9]\d{9}$/, "Enter a valid 10-digit mobile number"))
  .transform((v) => `+91${v.slice(-10)}`);

export const registerSchema = z
  .object({
    email,
    password,
    name,
    phone,
    city: z.string().trim().min(2, "Enter your city").max(80),
    state: z.string().trim().max(80).optional(),
    accountType: z.enum(["CLIENT", ...PROFESSION_IDS]).default("CLIENT"),
    // professionals only
    qualifications: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
    experienceYears: z.number().int().min(0).max(80).optional(),
    registrationBody: z.string().trim().min(2).max(120).optional(),
    registrationNumber: z.string().trim().min(3).max(60).optional(),
    workspaceName: z.string().trim().min(2).max(120).optional(),
    acceptTerms: z.literal(true, { error: "You must accept the Terms and Privacy Policy" }),
  })
  .superRefine((v, ctx) => {
    if (v.accountType === "CLIENT") return;
    const need = (path, ok, message) => ok || ctx.addIssue({ code: "custom", path: [path], message });
    need("qualifications", v.qualifications?.length, "Add at least one qualification");
    need("experienceYears", v.experienceYears !== undefined, "Enter your years of experience");
    if (needsRegistration(v.accountType)) {
      need("registrationBody", v.registrationBody, "Enter the body that registered you (e.g. ICAI)");
      need("registrationNumber", v.registrationNumber, "Enter your registration number");
    }
  });
export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
export const tokenSchema = z.object({ token: z.string().min(20).max(200) });
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ token: z.string().min(20).max(200), password });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: password,
});

export const publicUser = (u) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  phone: u.phone,
  role: u.role,
  status: u.status,
  emailVerifiedAt: u.emailVerifiedAt,
});

export async function sendVerification(user) {
  const token = await createAuthToken(user.id, "VERIFY_EMAIL", 24 * 60);
  sendMail({
    to: user.email,
    subject: "Verify your email",
    text: `Hello ${user.name},\n\nConfirm your email: ${env().APP_URL}/verify-email?token=${token}\n\nThis link expires in 24 hours. If you did not sign up, ignore this message.`,
  });
}

/** Always answers the same way whether or not the email is already registered (no account enumeration). */
export async function register(input, { ip, userAgent }) {
  await rateLimit(`register:ip:${ip ?? "unknown"}`, { limit: 10, windowSeconds: 3600 });
  await requireSetting(
    input.accountType === "CLIENT" ? "clientSignups" : "professionalSignups",
    "New accounts are not being accepted at the moment. Please try again later.",
  );
  const existing = await db().user.findUnique({ where: { email: input.email } });
  if (existing) {
    sendMail({
      to: existing.email,
      subject: "Sign-up attempt",
      text: "Someone tried to register with this email. If it was you, log in or reset your password. Otherwise ignore this message.",
    });
    await audit({
      action: "auth.register",
      outcome: "deny",
      actorId: existing.id,
      ip,
      userAgent,
      meta: { reason: "email_exists" },
    });
    return;
  }
  const passwordHash = await hashPassword(input.password);
  const isPro = input.accountType !== "CLIENT";
  const user = await db().$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        email: input.email,
        name: input.name,
        phone: input.phone,
        passwordHash,
        role: input.accountType,
      },
    });
    if (isPro) {
      const ws = await tx.workspace.create({
        data: { name: input.workspaceName ?? `${input.name}'s practice` },
      });
      await tx.membership.create({ data: { userId: u.id, workspaceId: ws.id, role: "OWNER" } });
      await tx.professionalProfile.create({
        data: {
          userId: u.id,
          workspaceId: ws.id,
          profession: input.accountType,
          city: input.city,
          state: input.state,
          qualifications: input.qualifications ?? [],
          experienceYears: input.experienceYears,
          registrationBody: input.registrationBody,
          registrationNumber: input.registrationNumber,
          slug: `${slugify(input.name)}-${randomBytes(3).toString("hex")}`,
        },
      });
    } else {
      await tx.clientProfile.create({ data: { userId: u.id, city: input.city, state: input.state } });
    }
    return u;
  });
  await sendVerification(user);
  await audit({
    action: "auth.register",
    actorId: user.id,
    ip,
    userAgent,
    meta: { accountType: input.accountType },
  });
}

export async function login({ email: addr, password: pw }, { ip, userAgent }) {
  await rateLimit(`login:ip:${ip ?? "unknown"}`, { limit: 20, windowSeconds: 900 });
  await rateLimit(`login:email:${addr}`, { limit: 8, windowSeconds: 900 });
  const user = await db().user.findUnique({ where: { email: addr } });
  const fail = async (reason) => {
    await audit({
      action: "auth.login",
      outcome: "deny",
      actorId: user?.id,
      ip,
      userAgent,
      meta: { reason },
    });
    throw new UnauthorizedError("Invalid email or password");
  };
  if (!user) {
    await dummyVerify(pw);
    return fail("unknown_email");
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError("Too many failed attempts. Try again later.", { status: 429, code: "account_locked" });
  }
  if (!(await verifyPassword(user.passwordHash, pw))) {
    const failed = user.failedLogins + 1;
    await db().user.update({
      where: { id: user.id },
      data: {
        failedLogins: failed >= 5 ? 0 : failed,
        lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60_000) : null,
      },
    });
    return fail("bad_password");
  }
  if (user.status === "SUSPENDED") {
    await audit({
      action: "auth.login",
      outcome: "deny",
      actorId: user.id,
      ip,
      userAgent,
      meta: { reason: "suspended" },
    });
    throw new AppError("This account is suspended", { status: 403, code: "suspended" });
  }
  await db().user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  const session = await createSession(user.id, { ip, userAgent });
  await audit({ action: "auth.login", actorId: user.id, ip, userAgent });
  return { user, session };
}

export async function verifyEmail(token, { ip, userAgent }) {
  const userId = await consumeAuthToken(token, "VERIFY_EMAIL");
  if (!userId) throw new ValidationError([{ path: "token", message: "Invalid or expired link" }]);
  const user = await db().user.update({
    where: { id: userId },
    data: { emailVerifiedAt: new Date(), status: "ACTIVE" },
  });
  await audit({ action: "auth.verify_email", actorId: userId, ip, userAgent });
  return user;
}

export async function resendVerification(user, { ip }) {
  if (user.status !== "PENDING_VERIFICATION") return;
  await rateLimit(`verify-resend:user:${user.id}`, { limit: 3, windowSeconds: 3600 });
  await sendVerification(user);
  await audit({ action: "auth.verify_resend", actorId: user.id, ip });
}

export async function sendPasswordReset(user) {
  const token = await createAuthToken(user.id, "RESET_PASSWORD", 60);
  sendMail({
    to: user.email,
    subject: "Reset your password",
    text: `Reset your password: ${env().APP_URL}/reset-password?token=${token}\n\nThis link expires in 1 hour and works once. If you did not ask for this, ignore this message.`,
  });
}

export async function forgotPassword({ email: addr }, { ip, userAgent }) {
  await rateLimit(`forgot:ip:${ip ?? "unknown"}`, { limit: 10, windowSeconds: 3600 });
  await rateLimit(`forgot:email:${addr}`, { limit: 3, windowSeconds: 3600 });
  const user = await db().user.findUnique({ where: { email: addr } });
  if (user && user.status !== "SUSPENDED") await sendPasswordReset(user);
  await audit({ action: "auth.forgot_password", actorId: user?.id, ip, userAgent });
}

export async function resetPassword({ token, password: pw }, { ip, userAgent }) {
  const userId = await consumeAuthToken(token, "RESET_PASSWORD");
  if (!userId) throw new ValidationError([{ path: "token", message: "Invalid or expired link" }]);
  await db().user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(pw), failedLogins: 0, lockedUntil: null },
  });
  await revokeAllSessions(userId); // sign out everywhere
  await db().pushSubscription.deleteMany({ where: { userId } });
  await audit({ action: "auth.reset_password", actorId: userId, ip, userAgent });
}

export async function changePassword(
  user,
  { currentPassword, newPassword },
  { ip, userAgent, keepSessionId },
) {
  await rateLimit(`pwchange:user:${user.id}`, { limit: 5, windowSeconds: 900 });
  if (!(await verifyPassword(user.passwordHash, currentPassword))) {
    await audit({ action: "auth.change_password", outcome: "deny", actorId: user.id, ip, userAgent });
    throw new ValidationError([{ path: "currentPassword", message: "Current password is incorrect" }]);
  }
  await db().user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
  await db().session.deleteMany({ where: { userId: user.id, id: { not: keepSessionId } } });
  await db().pushSubscription.deleteMany({ where: { userId: user.id } }); // this device can switch it on again
  await audit({ action: "auth.change_password", actorId: user.id, ip, userAgent });
}
