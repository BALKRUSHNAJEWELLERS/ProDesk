import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { listWorkflows } from "@/server/modules/workflows";

export const GET = inWorkspace("tasks:read", async ({ ctx, params }) =>
  Response.json({ items: await listWorkflows(ctx, z.uuid().parse(params.id)) }),
);
