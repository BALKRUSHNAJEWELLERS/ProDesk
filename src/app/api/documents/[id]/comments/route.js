import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { addComment, commentCreate, listComments } from "@/server/modules/documents";

const id = (p) => z.uuid().parse(p.id);
export const GET = inWorkspace("documents:read", async ({ ctx, params }) =>
  Response.json({ items: await listComments(ctx, id(params)) }),
);
export const POST = inWorkspace("documents:write", async ({ ctx, request, params }) =>
  Response.json(
    { comment: await addComment(ctx, id(params), await parseJson(request, commentCreate)) },
    { status: 201 },
  ),
);
