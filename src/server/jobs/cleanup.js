import "server-only";
import { db } from "../db";
import { logger } from "../logger";
import { storage } from "../storage";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const BATCH = 200;

/** Uploads nobody finished or attached. Phones may send the second half days later, hence 30 days for those. */
async function abandonedUploads(now) {
  const nowhere = { version: null, verification: null, purpose: { in: ["document", "verification"] } };
  const where = {
    OR: [
      { status: "PENDING_UPLOAD", createdAt: { lt: new Date(now - DAY) } },
      { status: "REJECTED", createdAt: { lt: new Date(now - 30 * DAY) }, ...nowhere },
      { status: "READY", createdAt: { lt: new Date(now - 30 * DAY) }, ...nowhere },
    ],
  };
  const files = await db().storedFile.findMany({
    where,
    select: { id: true, storageKey: true },
    take: BATCH,
  });
  let removed = 0;
  for (const f of files) {
    // The row goes first and only if still unused: a file somebody attached this moment must keep its content
    const { count } = await db().storedFile.deleteMany({ where: { id: f.id, ...where } });
    if (!count) continue;
    removed += 1;
    await storage()
      .remove(f.storageKey)
      .catch((err) => logger.error("could not remove an abandoned file", { file: f.id, err }));
  }
  return removed;
}

/** Remove what has no use any more: ended sessions, used-up links, old rate-limit counters, abandoned uploads. */
export async function cleanUp(now = new Date()) {
  const before = (ms) => new Date(+now - ms);
  const [sessions, links, counters] = await Promise.all([
    db().session.deleteMany({
      where: { OR: [{ expiresAt: { lt: now } }, { lastUsedAt: { lt: before(DAY) } }] },
    }),
    db().authToken.deleteMany({ where: { expiresAt: { lt: before(7 * DAY) } } }),
    db().rateLimitBucket.deleteMany({ where: { windowStart: { lt: before(2 * DAY) } } }),
  ]);
  return sessions.count + links.count + counters.count + (await abandonedUploads(now));
}
