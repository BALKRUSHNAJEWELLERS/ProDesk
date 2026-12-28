import { afterEach, beforeEach, expect, it, vi } from "vitest";

const after = vi.fn();
const runJobs = vi.fn(async () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original()), after: (fn) => after(fn) }));
vi.mock("@/server/jobs/runner", () => ({ runJobs }));

beforeEach(() => {
  process.env.DATABASE_URL ??= "postgresql://x";
  process.env.SESSION_SECRET ??= "x".repeat(40);
  process.env.APP_URL = "http://localhost:3000";
  after.mockReset();
  runJobs.mockClear();
});
afterEach(() => {
  delete process.env.VERCEL;
});

const call = async (method) => {
  const { route } = await import("@/server/api");
  const res = await route(async () => Response.json({}))(
    new Request("http://localhost:3000/api/x", { method }),
  );
  expect(res.status).toBe(200);
};

it("tells the host about work that goes on after the answer", async () => {
  const { keepAlive } = await import("@/server/background");
  const work = Promise.resolve("done");
  keepAlive(work);
  expect(await after.mock.calls[0][0]()).toBe("done");
});

it("does not fail outside a request", async () => {
  after.mockImplementation(() => {
    throw new Error("`after` was called outside a request scope");
  });
  const { keepAlive } = await import("@/server/background");
  expect(() => keepAlive(Promise.resolve())).not.toThrow();
});

it("on a serverless host, changes run the background jobs and reading does not", async () => {
  process.env.VERCEL = "1";
  await call("GET");
  expect(after).not.toHaveBeenCalled();
  await call("POST");
  await after.mock.calls[0][0]();
  expect(runJobs).toHaveBeenCalledTimes(1);
});

it("on an ordinary server the timer does that", async () => {
  await call("POST");
  expect(after).not.toHaveBeenCalled();
});
