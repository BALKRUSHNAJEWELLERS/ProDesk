import { route, parseJson, clientIp } from "@/server/api";
import { register, registerSchema } from "@/server/modules/auth";

export const POST = route(async ({ request }) => {
  const input = await parseJson(request, registerSchema);
  await register(input, { ip: clientIp(request), userAgent: request.headers.get("user-agent") });
  // Identical response whether or not the email already existed
  return Response.json({ ok: true, message: "Check your email to verify your address." }, { status: 201 });
});
