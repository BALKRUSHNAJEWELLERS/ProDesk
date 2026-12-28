import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { deleteTemplate, getTemplate, templatePatch, updateTemplate } from "@/server/modules/workflows";

const id = (p) => z.uuid().parse(p.id);
export const GET = inWorkspace("templates:read", async ({ ctx, params }) =>
  Response.json({ template: await getTemplate(ctx, id(params)) }),
);
export const PATCH = inWorkspace("templates:write", async ({ ctx, request, params }) =>
  Response.json({ template: await updateTemplate(ctx, id(params), await parseJson(request, templatePatch)) }),
);
export const DELETE = inWorkspace("templates:write", async ({ ctx, params }) => {
  await deleteTemplate(ctx, id(params));
  return new Response(null, { status: 204 });
});
