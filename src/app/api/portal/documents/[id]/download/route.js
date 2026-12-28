import { z } from "zod";
import { authed } from "@/server/guards";
import { linkQuery, parseQuery } from "@/server/api";
import { downloadSharedDocument } from "@/server/modules/portal-documents";

// The latest version of a document shared with this client, as a 60-second signed URL
export const GET = authed(async ({ actor, request, params }) =>
  Response.json(
    await downloadSharedDocument(actor, z.uuid().parse(params.id), parseQuery(request, linkQuery)),
    { headers: { "Cache-Control": "no-store" } },
  ),
);
