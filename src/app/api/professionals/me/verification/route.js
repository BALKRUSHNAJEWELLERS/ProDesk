import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { ForbiddenError } from "@/server/errors";
import { submitVerification, verificationSchema } from "@/server/modules/professionals";
import { isProfessional } from "@/server/policy";

export const POST = authed(async ({ actor, request }) => {
  if (!isProfessional(actor.user)) throw new ForbiddenError();
  const sub = await submitVerification(actor, await parseJson(request, verificationSchema));
  return Response.json({ verification: { id: sub.id, status: sub.status } }, { status: 201 });
});
