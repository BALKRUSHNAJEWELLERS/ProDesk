import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { assignClient, assignSchema } from "@/server/modules/clients";

export const POST = inWorkspace("clients:assign", async ({ ctx, request, params }) => {
  await assignClient(ctx, z.uuid().parse(params.id), await parseJson(request, assignSchema));
  return Response.json({ ok: true }, { status: 201 });
});
