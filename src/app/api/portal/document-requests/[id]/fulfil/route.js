import { z } from "zod";
import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { fulfilSchema } from "@/server/modules/document-requests";
import { fulfilRequest } from "@/server/modules/portal-documents";

// Step 3 (after PUT and POST /api/files/:id/complete): attach the uploaded file and close the request
export const POST = authed(async ({ actor, request, params }) =>
  Response.json(
    {
      document: await fulfilRequest(actor, z.uuid().parse(params.id), await parseJson(request, fulfilSchema)),
    },
    { status: 201 },
  ),
);
