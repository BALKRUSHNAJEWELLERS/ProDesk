import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { assignService, engagementCreate, listEngagements } from "@/server/modules/engagements";

const id = (p) => z.uuid().parse(p.id);
export const GET = inWorkspace("clients:read", async ({ ctx, params }) =>
  Response.json({ items: await listEngagements(ctx, id(params)) }),
);
export const POST = inWorkspace("clients:write", async ({ ctx, request, params }) =>
  Response.json(
    { service: await assignService(ctx, id(params), await parseJson(request, engagementCreate)) },
    { status: 201 },
  ),
);
