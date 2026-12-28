import { z } from "zod";
import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { actOnOwnRequest, requestAction } from "@/server/modules/service-requests";

export const PATCH = authed(async ({ actor, request, params }) =>
  Response.json({
    request: await actOnOwnRequest(actor, z.uuid().parse(params.id), await parseJson(request, requestAction)),
  }),
);
