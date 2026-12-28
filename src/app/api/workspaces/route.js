import { authed } from "@/server/guards";
import { db } from "@/server/db";

export const GET = authed(async ({ actor }) => {
  const ms = await db().membership.findMany({
    where: { userId: actor.user.id },
    include: { workspace: true },
  });
  return Response.json({
    items: ms.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      type: m.workspace.type,
      role: m.role,
    })),
  });
});
