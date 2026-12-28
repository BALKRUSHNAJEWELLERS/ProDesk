import { z } from "zod";
import { adminOnly } from "@/server/guards";
import { parseJson } from "@/server/api";
import { getUser, runUserAction, setUserStatus, userAction, userPatch } from "@/server/modules/admin";

export const GET = adminOnly(async ({ params }) =>
  Response.json({ user: await getUser(z.uuid().parse(params.id)) }),
);

export const PATCH = adminOnly(async ({ actor, request, params }) =>
  Response.json({
    user: await setUserStatus(actor, z.uuid().parse(params.id), await parseJson(request, userPatch)),
  }),
);

// Sign out everywhere, or send the person a password reset or verification email
export const POST = adminOnly(async ({ actor, request, params }) => {
  await runUserAction(actor, z.uuid().parse(params.id), (await parseJson(request, userAction)).action);
  return Response.json({ ok: true });
});
