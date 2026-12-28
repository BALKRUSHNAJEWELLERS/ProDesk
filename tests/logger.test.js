import { describe, it, expect, vi } from "vitest";
import { logger, redact } from "@/server/logger";

describe("redact", () => {
  it("masks sensitive keys at any depth", () => {
    const out = redact({
      email: "a@b.c",
      password: "x",
      nested: { Authorization: "Bearer t", ok: 1 },
      list: [{ sessionToken: "s" }],
    });
    expect(out.password).toBe("[REDACTED]");
    expect(out.nested.Authorization).toBe("[REDACTED]");
    expect(out.list[0].sessionToken).toBe("[REDACTED]");
    expect(out.email).toBe("a@b.c");
    expect(out.nested.ok).toBe(1);
  });
});

describe("error alerts", () => {
  it("tell a person once, without details, and never fail themselves", async () => {
    const send = vi.fn(async () => {
      throw new Error("no network");
    });
    vi.stubGlobal("fetch", send);
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.ALERT_WEBHOOK_URL = "https://chat.example/hook";
    try {
      const err = new Error("password=hunter2");
      logger.error("unhandled error", { err, path: "/api/tasks", requestId: "r1", email: "a@b.in" });
      logger.error("again");
      expect(send).toHaveBeenCalledTimes(1);
      expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({
        text: "Error: unhandled error | /api/tasks | request r1",
      });
    } finally {
      delete process.env.ALERT_WEBHOOK_URL;
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });
});
