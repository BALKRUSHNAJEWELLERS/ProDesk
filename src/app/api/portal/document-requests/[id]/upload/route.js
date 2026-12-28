import { z } from "zod";
import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { requestUploadSchema, startRequestUpload } from "@/server/modules/portal-documents";

// Step 1 of fulfilling a request: returns a signed upload URL scoped to the requesting workspace
export const POST = authed(async ({ actor, request, params }) =>
  Response.json(
    await startRequestUpload(actor, z.uuid().parse(params.id), await parseJson(request, requestUploadSchema)),
    { status: 201 },
  ),
);
