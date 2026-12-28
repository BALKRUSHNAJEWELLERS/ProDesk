import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { offerInput, submitOffer, withdrawOffer } from "@/server/modules/service-requests";

export const PUT = inWorkspace("clients:write", async ({ ctx, request, params }) => {
  const o = await submitOffer(ctx, z.uuid().parse(params.id), await parseJson(request, offerInput));
  return Response.json({ offer: { id: o.id, status: o.status, message: o.message, fee: o.fee } });
});
export const DELETE = inWorkspace("clients:write", async ({ ctx, params }) => {
  await withdrawOffer(ctx, z.uuid().parse(params.id));
  return Response.json({ ok: true });
});
