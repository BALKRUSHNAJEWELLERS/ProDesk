import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { reviewDocument, reviewInput } from "@/server/modules/documents";

export const POST = inWorkspace("documents:write", async ({ ctx, request, params }) =>
  Response.json({
    document: await reviewDocument(ctx, z.uuid().parse(params.id), await parseJson(request, reviewInput)),
  }),
);
