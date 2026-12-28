import "server-only";
import { z } from "zod";

const optional = (s) => z.preprocess((v) => (v === "" ? undefined : v), s.optional()); // VAR="" means "not set"

const schema = z
  .object({
    DATABASE_URL: z.string().min(1),
    DATABASE_POOL_MAX: optional(z.coerce.number().int().min(1).max(100)), // connections per server process
    SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
    APP_URL: z.url(),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).optional(),
    // Storage: "local" (dev only), "s3" or "cloudinary". S3_* are read by the S3 driver; see docs/10-api.md
    STORAGE_DRIVER: z.enum(["local", "s3", "cloudinary"]).optional(),
    // Cloudinary storage (STORAGE_DRIVER=cloudinary)
    CLOUDINARY_CLOUD_NAME: optional(z.string().min(1)),
    CLOUDINARY_API_KEY: optional(z.string().min(1)),
    CLOUDINARY_API_SECRET: optional(z.string().min(1)),
    // Virus scanner (clamd). Without it, uploads are only checked for type and size.
    CLAMAV_HOST: optional(z.string().min(1)),
    CLAMAV_PORT: optional(z.coerce.number().int().min(1).max(65535)),
    // How many of our own proxies stand in front of the server; the visitor's address is read accordingly
    TRUSTED_PROXIES: optional(z.coerce.number().int().min(1).max(5)),
    // Email over SMTP, e.g. smtps://user:password@host:465. Without it, development uses /dev/outbox.
    SMTP_URL: optional(z.url({ protocol: /^smtps?$/ })),
    MAIL_FROM: optional(z.string().min(3)),
    // Web push keys: npx web-push generate-vapid-keys
    VAPID_PUBLIC_KEY: optional(z.string().min(80)),
    VAPID_PRIVATE_KEY: optional(z.string().min(40)),
    VAPID_SUBJECT: optional(z.string().regex(/^(mailto:|https:\/\/)/)),
    // Where to report server errors: an address that accepts {"text": "..."} (Slack and others)
    ALERT_WEBHOOK_URL: optional(z.url({ protocol: /^https?$/ })),
    // Who runs reminders and deliveries: this server ("inline") or a scheduler calling /api/jobs/run ("external")
    JOBS: optional(z.enum(["inline", "external"])),
    CRON_SECRET: optional(z.string().min(32)),
    // Payment provider. "none" until an adapter exists in billing.js and has been tested.
    BILLING_PROVIDER: optional(z.enum(["none"])),
  })
  .superRefine((v, c) => {
    const need = (ok, path) => ok || c.addIssue({ code: "custom", path: [path], message: "Required" });
    if (v.SMTP_URL) need(v.MAIL_FROM, "MAIL_FROM");
    if (v.VAPID_PUBLIC_KEY || v.VAPID_PRIVATE_KEY)
      for (const k of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) need(v[k], k);
    if (v.JOBS === "external") need(v.CRON_SECRET, "CRON_SECRET");
  });

let cached;
/** Validated server-side environment. Throws on first use if misconfigured. */
export function env() {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      // Report which variables are wrong, never their values.
      const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Invalid environment configuration: ${names}`);
    }
    cached = parsed.data;
    if (process.env.NODE_ENV === "production" && /dev-only/i.test(cached.SESSION_SECRET)) {
      throw new Error("Invalid environment configuration: SESSION_SECRET is a development placeholder");
    }
  }
  return cached;
}
