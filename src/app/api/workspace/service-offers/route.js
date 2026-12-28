import { inWorkspace } from "@/server/guards";
import { pageParams } from "@/server/api";
import { listWorkspaceOffers } from "@/server/modules/service-requests";

export const GET = inWorkspace("clients:read", async ({ ctx, request }) =>
  Response.json(await listWorkspaceOffers(ctx, pageParams(request))),
);
