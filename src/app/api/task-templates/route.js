import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { createTemplate, listTemplates, templateCreate } from "@/server/modules/workflows";

export const GET = inWorkspace("templates:read", async ({ ctx }) =>
  Response.json({ items: await listTemplates(ctx) }),
);
export const POST = inWorkspace("templates:write", async ({ ctx, request }) =>
  Response.json(
    { template: await createTemplate(ctx, await parseJson(request, templateCreate)) },
    { status: 201 },
  ),
);
