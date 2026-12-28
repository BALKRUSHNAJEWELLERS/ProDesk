import "server-only";
import nodemailer from "nodemailer";
import { keepAlive, serverless } from "./background";
import { env } from "./env";
import { logger } from "./logger";

/** In-memory outbox, available outside production (used by tests and local development). */
// On globalThis so route handlers and server-rendered pages (separate bundles in dev) see one list.
export const outbox = (globalThis.__devOutbox ??= []);

/** Can email be sent at all? Outside production, messages without a provider go to the outbox. */
export const mailConfigured = () => Boolean(env().SMTP_URL) || process.env.NODE_ENV !== "production";

let transport;
const smtp = () =>
  (transport ??= nodemailer.createTransport({
    url: env().SMTP_URL,
    pool: !serverless(), // a connection kept from an earlier request would be dead there
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  }));

/** Send one email and wait for the provider to accept it. Throws when it does not. */
export async function deliverMail({ to, replyTo, subject, text, html }) {
  if (env().SMTP_URL) {
    await smtp().sendMail({
      from: env().MAIL_FROM,
      to,
      replyTo,
      subject,
      text,
      html,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    return;
  }
  if (process.env.NODE_ENV === "production") throw new Error("SMTP_URL is not set");
  outbox.push({ to, replyTo, subject, text, at: new Date() });
  if (outbox.length > 200) outbox.shift();
  logger.info("mail (dev outbox)", { to, subject, text });
}

/**
 * Send a sign-in email (verification, password reset) without waiting. These carry one-time links, which must
 * not be stored, so they skip the notification outbox. Not waiting also keeps the response time the same
 * whether or not the address has an account.
 */
export function sendMail(message) {
  keepAlive(
    deliverMail(message).catch((err) =>
      logger.error("email could not be sent", { subject: message.subject, err }),
    ),
  );
}
