import { adminOnly } from "@/server/guards";
import { parseJson } from "@/server/api";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { categoryCreate } from "@/server/modules/catalogue";

export const POST = adminOnly(async ({ actor, request }) => {
  const category = await db().category.create({ data: await parseJson(request, categoryCreate) });
  await audit({
    action: "admin.category_create",
    actorId: actor.user.id,
    resource: `category:${category.id}`,
  });
  return Response.json({ category }, { status: 201 });
});
