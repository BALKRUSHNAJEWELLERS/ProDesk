import { z } from "zod";
import { adminOnly } from "@/server/guards";
import { parseJson } from "@/server/api";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { servicePatch } from "@/server/modules/catalogue";

export const PATCH = adminOnly(async ({ actor, request, params }) => {
  const id = z.uuid().parse(params.id);
  const service = await db().service.update({ where: { id }, data: await parseJson(request, servicePatch) });
  await audit({ action: "admin.service_update", actorId: actor.user.id, resource: `service:${id}` });
  return Response.json({ service });
});
