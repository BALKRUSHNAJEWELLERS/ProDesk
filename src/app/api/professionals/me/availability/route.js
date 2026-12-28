import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { ForbiddenError } from "@/server/errors";
import { availabilitySchema, getAvailability, setAvailability } from "@/server/modules/availability";
import { isProfessional } from "@/server/policy";

const pro = (actor) => {
  if (!isProfessional(actor.user)) throw new ForbiddenError();
};

export const GET = authed(async ({ actor }) => {
  pro(actor);
  return Response.json(await getAvailability(actor.user.id));
});
export const PUT = authed(async ({ actor, request }) => {
  pro(actor);
  return Response.json(await setAvailability(actor, await parseJson(request, availabilitySchema)));
});
