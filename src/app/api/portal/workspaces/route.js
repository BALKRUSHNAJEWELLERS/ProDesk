import { authed } from "@/server/guards";
import { db } from "@/server/db";

// The professionals/firms I am a client of
export const GET = authed(async ({ actor }) => {
  const recs = await db().clientRecord.findMany({
    where: { clientUserId: actor.user.id, status: "ACTIVE" },
    select: { id: true, workspace: { select: { id: true, name: true } } },
  });
  return Response.json({
    items: recs.map((r) => ({ clientRecordId: r.id, workspaceName: r.workspace.name })),
  });
});
