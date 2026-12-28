import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { ForbiddenError } from "@/server/errors";
import { getOwnProfile, profilePatch, updateOwnProfile } from "@/server/modules/professionals";
import { isProfessional } from "@/server/policy";

const pro = (actor) => {
  if (!isProfessional(actor.user)) throw new ForbiddenError();
};

export const GET = authed(async ({ actor }) => {
  pro(actor);
  return Response.json({ profile: await getOwnProfile(actor.user.id) });
});
export const PATCH = authed(async ({ actor, request }) => {
  pro(actor);
  return Response.json({
    profile: await updateOwnProfile(actor.user.id, await parseJson(request, profilePatch)),
  });
});
