import "server-only";
import { db } from "./db";
import { route, clientIp } from "./api";
import { AppError, ForbiddenError, UnauthorizedError, ValidationError } from "./errors";
import { loadSession, readToken } from "./auth/session";
import { authorize, isAdmin } from "./policy";
import { tenantDb } from "./tenant";
import { audit } from "./audit";

/** Resolve the signed-in user from the session cookie. Throws 401/403. */
export async function getActor(request, { allowPending = false } = {}) {
  const session = await loadSession(readToken(request), {
    touch: request.headers.get("x-background") !== "1",
  });
  if (!session) throw new UnauthorizedError();
  const { user } = session;
  // Changes saved offline name their owner: they must never be sent as whoever is signed in now
  const owner = request.headers.get("x-user-id");
  if (owner && owner !== user.id) throw new UnauthorizedError("Signed in as someone else");
  if (user.status === "SUSPENDED") throw new ForbiddenError("This account is suspended");
  if (user.status === "PENDING_VERIFICATION" && !allowPending) {
    throw new AppError("Verify your email address to continue", { status: 403, code: "email_not_verified" });
  }
  return { user, session, ip: clientIp(request), userAgent: request.headers.get("user-agent") };
}

/**
 * Bind an actor to one of their workspaces. The workspace comes from the `x-workspace-id` header (or ?ws= on
 * plain download links, which cannot send headers), or implicitly when the user belongs to exactly one. Membership is always re-checked server-side.
 */
export async function workspaceContext(request, actor) {
  const memberships = await db().membership.findMany({ where: { userId: actor.user.id } });
  if (!memberships.length) throw new ForbiddenError("No workspace access");
  const requested =
    request.headers.get("x-workspace-id") ??
    (request.method === "GET" ? new URL(request.url).searchParams.get("ws") : null);
  let m;
  if (requested) {
    m = memberships.find((x) => x.workspaceId === requested);
    if (!m) throw new ForbiddenError("No access to this workspace");
  } else if (memberships.length === 1) {
    m = memberships[0];
  } else {
    throw new ValidationError([
      { path: "x-workspace-id", message: "Header required when you belong to several workspaces" },
    ]);
  }
  return { ...actor, membership: m, workspaceId: m.workspaceId, role: m.role, db: tenantDb(m.workspaceId) };
}

/** Any signed-in (verified) user. Handler gets { actor }. */
export const authed = (handler, opts) =>
  route(async (a) => handler({ ...a, actor: await getActor(a.request, opts) }));

/** Workspace member holding `permission`. Handler gets { ctx } with a tenant-scoped `ctx.db`. */
export const inWorkspace = (permission, handler) =>
  route(async (a) => {
    const actor = await getActor(a.request);
    const ctx = await workspaceContext(a.request, actor);
    await authorize(ctx, permission);
    return handler({ ...a, ctx });
  });

/** Platform Super Admin only. */
export const adminOnly = (handler) =>
  route(async (a) => {
    const actor = await getActor(a.request);
    if (!isAdmin(actor.user)) {
      await audit({
        action: "authz.deny",
        outcome: "deny",
        actorId: actor.user.id,
        resource: "admin",
        ip: actor.ip,
        userAgent: actor.userAgent,
      });
      throw new ForbiddenError();
    }
    return handler({ ...a, actor });
  });
