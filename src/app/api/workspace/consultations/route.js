import { inWorkspace } from "@/server/guards";
import { pageParams, parseQuery } from "@/server/api";
import { listWorkspaceConsultations, statusFilter } from "@/server/modules/consultations";

export const GET = inWorkspace("clients:read", async ({ ctx, request }) =>
  Response.json(
    await listWorkspaceConsultations(ctx, parseQuery(request, statusFilter), pageParams(request)),
  ),
);
