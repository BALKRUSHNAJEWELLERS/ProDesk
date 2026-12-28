import { authed } from "@/server/guards";
import { pageParams } from "@/server/api";
import { listVisibleTasks } from "@/server/modules/tasks";

export const GET = authed(async ({ actor, request }) =>
  Response.json(await listVisibleTasks(actor, pageParams(request))),
);
