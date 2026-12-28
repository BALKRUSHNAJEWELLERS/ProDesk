import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { tickSchema } from "@/server/schema";
import { tickDeliverable } from "@/server/modules/engagements";

export const PATCH = inWorkspace("clients:write", async ({ ctx, request, params }) =>
  Response.json({
    service: await tickDeliverable(ctx, z.uuid().parse(params.id), await parseJson(request, tickSchema)),
  }),
);
