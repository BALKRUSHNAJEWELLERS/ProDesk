import { z } from "zod";
import { adminOnly } from "@/server/guards";
import { parseJson } from "@/server/api";
import { decideVerification, decisionSchema, getVerification } from "@/server/modules/admin";

export const GET = adminOnly(async ({ params }) =>
  Response.json({ verification: await getVerification(z.uuid().parse(params.id)) }),
);

export const PATCH = adminOnly(async ({ actor, request, params }) => {
  const v = await decideVerification(
    actor,
    z.uuid().parse(params.id),
    await parseJson(request, decisionSchema),
  );
  return Response.json({ verification: { id: v.id, status: v.status } });
});
