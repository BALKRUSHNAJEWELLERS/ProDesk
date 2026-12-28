import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { engagementPatch, updateEngagement } from "@/server/modules/engagements";

export const PATCH = inWorkspace("clients:write", async ({ ctx, request, params }) =>
  Response.json({
    service: await updateEngagement(
      ctx,
      z.uuid().parse(params.id),
      await parseJson(request, engagementPatch),
    ),
  }),
);
