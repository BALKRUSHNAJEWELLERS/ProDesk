import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { tickSchema } from "@/server/schema";
import { tickTask } from "@/server/modules/tasks";

export const PATCH = inWorkspace("tasks:write", async ({ ctx, request, params }) =>
  Response.json({
    task: await tickTask(ctx, z.uuid().parse(params.id), await parseJson(request, tickSchema)),
  }),
);
