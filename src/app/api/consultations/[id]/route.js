import { z } from "zod";
import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { actAsClient, clientAction } from "@/server/modules/consultations";

export const PATCH = authed(async ({ actor, request, params }) => {
  const c = await actAsClient(actor, z.uuid().parse(params.id), await parseJson(request, clientAction));
  return Response.json({
    consultation: { id: c.id, status: c.status, startsAt: c.startsAt, proposedStartsAt: c.proposedStartsAt },
  });
});
