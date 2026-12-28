import "server-only";
import { db } from "./db";
import { logger } from "./logger";

/**
 * Append an audit record. Never throws: auditing must not break the request,
 * but failures are logged loudly so they are noticed.
 * Never pass secrets or document contents in `meta`.
 */
export async function audit({
  action,
  outcome = "allow",
  actorId,
  workspaceId,
  resource,
  ip,
  userAgent,
  meta,
}) {
  try {
    await db().auditLog.create({
      data: { action, outcome, actorId, workspaceId, resource, ip, userAgent, meta },
    });
  } catch (err) {
    logger.error("audit write failed", { err, action });
  }
}
