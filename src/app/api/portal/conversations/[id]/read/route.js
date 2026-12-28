import { z } from "zod";
import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { readOwnConversation, readSchema } from "@/server/modules/messaging";

export const POST = authed(async ({ actor, request, params }) => {
  await readOwnConversation(actor, z.uuid().parse(params.id), await parseJson(request, readSchema));
  return Response.json({ ok: true });
});
