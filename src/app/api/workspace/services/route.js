import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { addOffering, listOfferings, offeringCreate } from "@/server/modules/catalogue";

export const GET = inWorkspace("services:read", async ({ ctx }) =>
  Response.json({ items: await listOfferings(ctx) }),
);
export const POST = inWorkspace("services:write", async ({ ctx, request }) =>
  Response.json(
    { offering: await addOffering(ctx, await parseJson(request, offeringCreate)) },
    { status: 201 },
  ),
);
