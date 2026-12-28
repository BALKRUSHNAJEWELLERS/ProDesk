import { z } from "zod";
import { inWorkspace } from "@/server/guards";
import { parseJson } from "@/server/api";
import { readConversation, readSchema } from "@/server/modules/messaging";

export const POST = inWorkspace("messages:read", async ({ ctx, request, params }) => {
  await readConversation(ctx, z.uuid().parse(params.id), await parseJson(request, readSchema));
  return Response.json({ ok: true });
});
