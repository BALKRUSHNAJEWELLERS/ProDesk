import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { offeringPatch, removeOffering, updateOffering } from "@/server/modules/catalogue";

export const PATCH = inWorkspace("services:write", async ({ ctx, request, params }) =>
  Response.json({
    offering: await updateOffering(ctx, z.uuid().parse(params.id), await parseJson(request, offeringPatch)),
  }),
);
export const DELETE = inWorkspace("services:write", async ({ ctx, params }) => {
  await removeOffering(ctx, z.uuid().parse(params.id));
  return new Response(null, { status: 204 });
});
