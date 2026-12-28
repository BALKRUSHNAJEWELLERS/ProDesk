import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { cancelRequest, requestPatch } from "@/server/modules/document-requests";

export const PATCH = inWorkspace("docrequests:write", async ({ ctx, request, params }) => {
  await parseJson(request, requestPatch);
  const r = await cancelRequest(ctx, z.uuid().parse(params.id));
  return Response.json({ request: { id: r.id, status: r.status } });
});
