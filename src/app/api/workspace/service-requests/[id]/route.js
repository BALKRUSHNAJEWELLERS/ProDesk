import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { completeAsProfessional, workspaceRequestAction } from "@/server/modules/service-requests";

export const PATCH = inWorkspace("clients:write", async ({ ctx, request, params }) => {
  await parseJson(request, workspaceRequestAction);
  const r = await completeAsProfessional(ctx, z.uuid().parse(params.id));
  return Response.json({ request: { id: r.id, status: r.status } });
});
