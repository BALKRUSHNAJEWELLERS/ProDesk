import "server-only";
import { db } from "./db";
import { RateLimitError } from "./errors";

/**
 * Fixed-window rate limit backed by PostgreSQL (one atomic upsert per check).
 * Swap for Redis when traffic requires; the call signature stays the same.
 *
 * @param {string} key e.g. `login:ip:${ip}` or `login:email:${email}`
 * @param {{limit:number, windowSeconds:number}} opts
 * @throws {RateLimitError} when the limit is exceeded
 */
export async function rateLimit(key, { limit, windowSeconds }) {
  const rows = await db().$queryRaw`
    INSERT INTO rate_limit_buckets (key, count, "windowStart")
    VALUES (${key}, 1, now())
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limit_buckets."windowStart" < now() - make_interval(secs => ${windowSeconds}) THEN 1 ELSE rate_limit_buckets.count + 1 END,
      "windowStart" = CASE WHEN rate_limit_buckets."windowStart" < now() - make_interval(secs => ${windowSeconds}) THEN now() ELSE rate_limit_buckets."windowStart" END
    RETURNING count, EXTRACT(EPOCH FROM (rate_limit_buckets."windowStart" + make_interval(secs => ${windowSeconds}) - now()))::int AS retry`;
  const { count, retry } = rows[0];
  if (count > limit) throw new RateLimitError(Math.max(1, retry));
}
