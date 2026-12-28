import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { deleteTask, getTask, taskPatch, updateTask } from "@/server/modules/tasks";

const id = (p) => z.uuid().parse(p.id);
export const GET = inWorkspace("tasks:read", async ({ ctx, params }) =>
  Response.json({ task: await getTask(ctx, id(params)) }),
);
export const PATCH = inWorkspace("tasks:write", async ({ ctx, request, params }) =>
  Response.json({ task: await updateTask(ctx, id(params), await parseJson(request, taskPatch)) }),
);
export const DELETE = inWorkspace("tasks:write", async ({ ctx, params }) => {
  await deleteTask(ctx, id(params));
  return new Response(null, { status: 204 });
});
