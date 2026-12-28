import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { loadSession, COOKIE } from "./auth/session";
import { tenantDb } from "./tenant";
import { WORKSPACE_COOKIE } from "./modules/workspaces";

// Session access for Server Components (pages and layouts). The proxy only checks that a cookie exists;
// THIS is the real gate: it validates the session in the database and the user's role on every render.

/** The signed-in session for this request, or null. Deduplicated per request. */
export const currentSession = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? loadSession(token) : null;
});

/** Where each kind of account lands after signing in. */
export function homeFor(user) {
  if (user.role === "SUPER_ADMIN") return "/admin";
  if (user.role === "CLIENT") return "/client";
  return "/pro";
}

const kindOf = (user) => (user.role === "SUPER_ADMIN" ? "admin" : user.role === "CLIENT" ? "client" : "pro");

/** Require a signed-in, verified, non-suspended user of the given kind ("client" | "pro" | "admin"). */
export async function requireRole(kind) {
  const session = await currentSession();
  if (!session) redirect("/login");
  const { user } = session;
  if (user.status === "SUSPENDED") redirect("/login?error=suspended");
  if (user.status === "PENDING_VERIFICATION") redirect("/verify-email");
  if (kindOf(user) !== kind) redirect(homeFor(user)); // right account, wrong area
  const h = await headers();
  return {
    user,
    session,
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    userAgent: h.get("user-agent"),
  };
}

/**
 * Professional actor bound to one workspace (tenant-scoped db included), for dashboard pages: the practice
 * chosen in the switcher if they are still a member of it, otherwise their own.
 *   profile           their own professional profile
 *   workspaceProfile  the profile of the practice being viewed (decides, for example, whether fees are public)
 */
export const requirePro = cache(async () => {
  const actor = await requireRole("pro");
  const profile = await db().professionalProfile.findUnique({ where: { userId: actor.user.id } });
  if (!profile) redirect("/login");
  const memberships = await db().membership.findMany({
    where: { userId: actor.user.id },
    include: { workspace: { select: { name: true, professionalProfile: true } } },
    orderBy: { createdAt: "asc" },
  });
  const chosen = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const membership =
    memberships.find((m) => m.workspaceId === chosen) ??
    memberships.find((m) => m.workspaceId === profile.workspaceId);
  if (!membership) redirect("/login");
  return {
    ...actor,
    profile,
    membership,
    workspaceProfile: membership.workspace.professionalProfile,
    isOwnWorkspace: membership.workspaceId === profile.workspaceId,
    workspaces: memberships.map((m) => ({ id: m.workspaceId, name: m.workspace.name })),
    workspaceId: membership.workspaceId,
    role: membership.role,
    db: tenantDb(membership.workspaceId),
  };
});
export const requireClient = cache(() => requireRole("client"));
export const requireAdmin = cache(() => requireRole("admin"));
