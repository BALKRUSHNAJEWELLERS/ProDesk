import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { linkQuery, parseQuery } from "@/server/api";
import { downloadDocument } from "@/server/modules/documents";

// Returns a 60-second signed URL (never the bytes). Every call is audited. ?preview=1 shows it in place.
export const GET = inWorkspace("documents:read", async ({ ctx, request, params }) =>
  Response.json(await downloadDocument(ctx, z.uuid().parse(params.id), parseQuery(request, linkQuery)), {
    headers: { "Cache-Control": "no-store" },
  }),
);
