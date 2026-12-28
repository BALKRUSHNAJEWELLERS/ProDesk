import { inWorkspace } from "@/server/guards";
import { pageParams, parseQuery } from "@/server/api";
import { activityFilter, listActivity } from "@/server/modules/messaging";

export const GET = inWorkspace("activity:read", async ({ ctx, request }) =>
  Response.json(await listActivity(ctx, parseQuery(request, activityFilter), pageParams(request))),
);
