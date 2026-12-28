import { describe, it, expect, vi } from "vitest";
import { z } from "zod";
import { route, parseJson } from "@/server/api";
import { NotFoundError, RateLimitError } from "@/server/errors";

vi.spyOn(console, "log").mockImplementation(() => {});
vi.spyOn(console, "error").mockImplementation(() => {});
vi.spyOn(console, "warn").mockImplementation(() => {});

const req = (body, init = {}) => new Request("http://localhost/api/x", { method: "POST", body, ...init });

describe("route()", () => {
  it("returns the handler response with a request id", async () => {
    const res = await route(async () => Response.json({ ok: true }))(req("{}"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });
  it("maps AppErrors to their status and uniform JSON", async () => {
    const res = await route(async () => {
      throw new NotFoundError();
    })(req("{}"));
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("not_found");
  });
  it("hides internals of unknown errors", async () => {
    const res = await route(async () => {
      throw new Error("db password is hunter2");
    })(req("{}"));
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("hunter2");
  });
  it("refuses a body above 1 MB and leaves out zero characters", async () => {
    const echo = route(async ({ request }) =>
      Response.json(await parseJson(request, z.object({ t: z.string() }))),
    );
    const big = await echo(req(JSON.stringify({ t: "x".repeat(1024 * 1024) })));
    expect(big.status).toBe(413);
    expect((await big.json()).error.code).toBe("too_large");
    const zero = await echo(req(JSON.stringify({ t: "a\u0000b" })));
    expect(await zero.json()).toEqual({ t: "ab" });
  });
  it("turns Zod failures into 400", async () => {
    const res = await route(async ({ request }) => {
      await parseJson(request, z.object({ n: z.number() }));
      return Response.json({});
    })(req('{"n":"x"}'));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("validation_error");
  });
  it("rejects non-JSON bodies", async () => {
    const res = await route(async ({ request }) => {
      await parseJson(request, z.object({}));
      return Response.json({});
    })(req("not json"));
    expect(res.status).toBe(400);
  });
  it("sets Retry-After on rate limit errors", async () => {
    const res = await route(async () => {
      throw new RateLimitError(30);
    })(req("{}"));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("30");
  });
});

it("describes length and range problems in plain words", async () => {
  const schema = z.object({
    name: z.string().min(2),
    code: z.string().min(2),
    days: z.number().max(9),
    own: z.string().min(1, "Write something first"),
  });
  const res = await route(({ request }) => parseJson(request, schema))(
    new Request("http://localhost/api/x", {
      method: "POST",
      body: JSON.stringify({ name: "", code: "a", days: 10, own: "" }),
    }),
  );
  const { error } = await res.json();
  expect(error.details.map((d) => d.message)).toEqual([
    "This field is required",
    "Enter at least 2 characters",
    "Must be 9 or less",
    "Write something first",
  ]);
});
