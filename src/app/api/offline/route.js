import { authed, workspaceContext } from "@/server/guards";
import { ForbiddenError } from "@/server/errors";
import { isAdmin, isProfessional } from "@/server/policy";
import { clientSnapshot, practiceSnapshot } from "@/server/modules/offline";

/** What this person may keep on their device for reading offline. Administrators keep nothing. */
export const GET = authed(async ({ actor, request }) => {
  if (isAdmin(actor.user)) throw new ForbiddenError("Administration is not available offline");
  const data = isProfessional(actor.user)
    ? await practiceSnapshot(await workspaceContext(request, actor))
    : await clientSnapshot(actor);
  return Response.json(
    { userId: actor.user.id, savedAt: new Date().toISOString(), data },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
