import { z } from "zod";
import { adminOnly } from "@/server/guards";
import { parseJson } from "@/server/api";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { categoryPatch } from "@/server/modules/catalogue";

export const PATCH = adminOnly(async ({ actor, request, params }) => {
  const id = z.uuid().parse(params.id);
  const category = await db().category.update({
    where: { id },
    data: await parseJson(request, categoryPatch),
  });
  await audit({ action: "admin.category_update", actorId: actor.user.id, resource: `category:${id}` });
  return Response.json({ category });
});
