import { authed } from "@/server/guards";
import { db } from "@/server/db";
import { publicUser } from "@/server/modules/auth";
import { PERMISSIONS } from "@/server/policy";

export const GET = authed(
  async ({ actor }) => {
    const memberships = await db().membership.findMany({
      where: { userId: actor.user.id },
      include: { workspace: { select: { id: true, name: true, type: true } } },
    });
    return Response.json(
      {
        user: publicUser(actor.user),
        workspaces: memberships.map((m) => ({
          id: m.workspace.id,
          name: m.workspace.name,
          type: m.workspace.type,
          role: m.role,
          restrictToAssigned: m.restrictToAssigned,
          permissions: [...PERMISSIONS[m.role]],
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
  { allowPending: true },
);
