import { inWorkspace } from "@/server/guards";
import { pageParams, parseJson, parseQuery } from "@/server/api";
import { createDocument, documentCreate, documentFilter, listDocuments } from "@/server/modules/documents";

export const GET = inWorkspace("documents:read", async ({ ctx, request }) =>
  Response.json(await listDocuments(ctx, parseQuery(request, documentFilter), pageParams(request))),
);
export const POST = inWorkspace("documents:write", async ({ ctx, request }) =>
  Response.json(
    { document: await createDocument(ctx, await parseJson(request, documentCreate)) },
    { status: 201 },
  ),
);
