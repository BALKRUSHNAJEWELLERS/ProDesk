import { route, parseJson } from "@/server/api";
import { getActor, workspaceContext } from "@/server/guards";
import { authorize } from "@/server/policy";
import { rateLimit } from "@/server/rate-limit";
import { createPendingFile, uploadSchema } from "@/server/modules/files";

// Step 1 of an upload. Documents need documents:write; verification files need workspace ownership.
export const POST = route(async ({ request }) => {
  const actor = await getActor(request);
  const input = await parseJson(request, uploadSchema);
  await rateLimit(`upload:user:${actor.user.id}`, { limit: 120, windowSeconds: 3600 });
  const ctx = await workspaceContext(request, actor);
  await authorize(ctx, input.purpose === "verification" ? "workspace:manage" : "documents:write");
  const out = await createPendingFile({ workspaceId: ctx.workspaceId, uploaderId: actor.user.id, ...input });
  return Response.json(out, { status: 201 });
});
