import { clientIp, parseJson, route } from "@/server/api";
import { contactSchema, sendContactMessage } from "@/server/modules/contact";

// PUBLIC: contact form (rate limited by IP)
export const POST = route(async ({ request }) => {
  await sendContactMessage(await parseJson(request, contactSchema), { ip: clientIp(request) });
  return Response.json({ ok: true });
});
