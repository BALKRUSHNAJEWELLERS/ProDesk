import { inWorkspace } from "@/server/guards";
import { pageParams } from "@/server/api";
import { listBoard } from "@/server/modules/service-requests";

export const GET = inWorkspace("clients:read", async ({ ctx, request }) =>
  Response.json(await listBoard(ctx, pageParams(request))),
);
