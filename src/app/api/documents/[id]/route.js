import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { deleteDocument, documentPatch, getDocument, updateDocument } from "@/server/modules/documents";

const id = (p) => z.uuid().parse(p.id);
export const GET = inWorkspace("documents:read", async ({ ctx, params }) =>
  Response.json({ document: await getDocument(ctx, id(params)) }),
);
export const PATCH = inWorkspace("documents:write", async ({ ctx, request, params }) =>
  Response.json({ document: await updateDocument(ctx, id(params), await parseJson(request, documentPatch)) }),
);
export const DELETE = inWorkspace("documents:delete", async ({ ctx, params }) => {
  await deleteDocument(ctx, id(params));
  return new Response(null, { status: 204 });
});
