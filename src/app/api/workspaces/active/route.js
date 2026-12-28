import { z } from "zod";
import { cookies } from "next/headers";
import { authed } from "@/server/guards";
import { parseJson } from "@/server/api";
import { assertMembership, WORKSPACE_COOKIE } from "@/server/modules/workspaces";

/** Choose which practice the pages show. Only a preference: membership is re-checked on every page load. */
export const PUT = authed(async ({ actor, request }) => {
  const { workspaceId } = await parseJson(request, z.object({ workspaceId: z.uuid() }));
  await assertMembership(actor.user.id, workspaceId);
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 365 * 86400,
  });
  return Response.json({ ok: true });
});
