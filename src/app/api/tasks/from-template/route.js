import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { startWorkflow, workflowStart } from "@/server/modules/engagements";

export const POST = inWorkspace("tasks:write", async ({ ctx, request }) =>
  Response.json(await startWorkflow(ctx, await parseJson(request, workflowStart)), { status: 201 }),
);
