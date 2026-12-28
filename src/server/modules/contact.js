import "server-only";
import { z } from "zod";
import { site } from "@/config/site";
import { AppError } from "../errors";
import { logger } from "../logger";
import { deliverMail, mailConfigured } from "../mail";
import { rateLimit } from "../rate-limit";
import { getSettings } from "./settings";

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  message: z.string().trim().min(10).max(4000),
});

/** Can a message be delivered? The form is shown only then. */
export const contactOpen = (settings) => Boolean(settings.contactEmail) && mailConfigured();

/** Forward a message from the public contact page by email. It is not stored. */
export async function sendContactMessage({ name, email, message }, { ip }) {
  const settings = await getSettings();
  const closed = () =>
    new AppError("Your message could not be sent. Please use the contact details on this page.", {
      status: 503,
      code: "contact_unavailable",
    });
  if (!contactOpen(settings)) throw closed();
  await rateLimit(`contact:ip:${ip ?? "unknown"}`, { limit: 5, windowSeconds: 3600 });
  await rateLimit("contact:all", { limit: 100, windowSeconds: 3600 }); // our mailbox is not a target
  try {
    await deliverMail({
      to: settings.contactEmail,
      replyTo: { name: name.replace(/[\r\n]+/g, " "), address: email },
      subject: `${site.name} contact form`,
      text: `${message}\n\n${name}\n${email}`,
    });
  } catch (err) {
    logger.error("contact message could not be sent", { err });
    throw closed();
  }
}
