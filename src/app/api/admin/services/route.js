import { adminOnly } from "@/server/guards";
import { parseJson } from "@/server/api";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { serviceCreate } from "@/server/modules/catalogue";

export const POST = adminOnly(async ({ actor, request }) => {
  const service = await db().service.create({ data: await parseJson(request, serviceCreate) });
  await audit({ action: "admin.service_create", actorId: actor.user.id, resource: `service:${service.id}` });
  return Response.json({ service }, { status: 201 });
});
