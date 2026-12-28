// Needs a running database. Run with: RUN_DB_TESTS=1 npm test
import { describe, it, expect } from "vitest";

describe.skipIf(!process.env.RUN_DB_TESTS)("database (integration)", () => {
  it("applies migrations and enforces rate limits atomically", async () => {
    process.env.SESSION_SECRET ??= "x".repeat(40);
    process.env.APP_URL ??= "http://localhost:3000";
    const { rateLimit } = await import("@/server/rate-limit");
    const { RateLimitError } = await import("@/server/errors");
    const key = `test:${Date.now()}`;
    await rateLimit(key, { limit: 2, windowSeconds: 60 });
    await rateLimit(key, { limit: 2, windowSeconds: 60 });
    await expect(rateLimit(key, { limit: 2, windowSeconds: 60 })).rejects.toBeInstanceOf(RateLimitError);
  });

  it("writes audit records", async () => {
    const { audit } = await import("@/server/audit");
    const { db } = await import("@/server/db");
    const action = `test.audit.${Date.now()}`;
    await audit({ action, outcome: "allow", meta: { n: 1 } });
    expect(await db().auditLog.count({ where: { action } })).toBe(1);
  });
});
