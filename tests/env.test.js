import { describe, it, expect, beforeEach, vi } from "vitest";

describe("env()", () => {
  beforeEach(() => vi.resetModules());

  it("rejects a short SESSION_SECRET", async () => {
    process.env.DATABASE_URL = "postgresql://x";
    process.env.SESSION_SECRET = "short";
    process.env.APP_URL = "http://localhost:3000";
    const { env } = await import("@/server/env");
    expect(() => env()).toThrow();
  });

  it("accepts a valid configuration", async () => {
    process.env.DATABASE_URL = "postgresql://x";
    process.env.SESSION_SECRET = "a".repeat(40);
    process.env.APP_URL = "http://localhost:3000";
    const { env } = await import("@/server/env");
    expect(env().APP_URL).toBe("http://localhost:3000");
  });
});
