import { inWorkspace } from "@/server/guards";
import { pageParams, parseJson, parseQuery } from "@/server/api";
import { createTask, listTasks, taskCreate, taskFilter } from "@/server/modules/tasks";

export const GET = inWorkspace("tasks:read", async ({ ctx, request }) =>
  Response.json(await listTasks(ctx, parseQuery(request, taskFilter), pageParams(request))),
);
export const POST = inWorkspace("tasks:write", async ({ ctx, request }) =>
  Response.json({ task: await createTask(ctx, await parseJson(request, taskCreate)) }, { status: 201 }),
);
