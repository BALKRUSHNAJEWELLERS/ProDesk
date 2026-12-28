import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { fulfilSchema, receiveRequest } from "@/server/modules/document-requests";

// The practice received the file outside the portal (email, in person) and attaches it to the request
export const POST = inWorkspace("documents:write", async ({ ctx, request, params }) =>
  Response.json(
    {
      document: await receiveRequest(ctx, z.uuid().parse(params.id), await parseJson(request, fulfilSchema)),
    },
    { status: 201 },
  ),
);
