import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { itrPatch, updateEnquiry } from "@/server/modules/itr";

export const PATCH = inWorkspace("itr:write", async ({ ctx, request, params }) => {
  await updateEnquiry(ctx, z.uuid().parse(params.id), await parseJson(request, itrPatch));
  return Response.json({ ok: true });
});
