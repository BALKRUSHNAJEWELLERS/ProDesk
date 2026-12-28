import "server-only";
import { randomUUID } from "node:crypto";
import { z, ZodError } from "zod";
import { AppError, ForbiddenError, ValidationError } from "./errors";
import { env } from "./env";
import { logger } from "./logger";
import { keepAlive, serverless } from "./background";
import { hasNul } from "@/lib/redirect";

// Plain wording for the length and range limits people actually hit; schema-specific messages still win
z.config({
  customError: ({ code, origin, minimum, maximum, input }) => {
    if (origin === "string" && code === "too_small")
      return input === "" ? "This field is required" : `Enter at least ${minimum} characters`;
    if (origin === "string" && code === "too_big") return `Use at most ${maximum} characters`;
    if (origin === "number" && code === "too_small") return `Must be ${minimum} or more`;
    if (origin === "number" && code === "too_big") return `Must be ${maximum} or less`;
  },
});

/**
 * The visitor's address. Each proxy adds the address it saw at the END of the header, so only the last entries
 * are ours; whatever comes before them was typed by the visitor and would let them dodge rate limits.
 */
export function clientIp(request) {
  const hops = request.headers.get("x-forwarded-for")?.split(",") ?? [];
  return (
    hops
      .at(-Math.min(env().TRUSTED_PROXIES ?? 1, hops.length))
      ?.trim()
      .slice(0, 64) || null
  );
}
const REQUEST_ID = /^[\w-]{8,64}$/;

/** Without a timer, every change sends the emails and reminders that are due by then. Loaded when needed. */
const afterChange = () =>
  import("./jobs/runner").then((m) => m.runJobs()).catch((err) => logger.error("background jobs", { err }));

/**
 * Wrap a Route Handler: request id, structured logging, uniform JSON errors.
 *
 *   export const POST = route(async ({ request, log, params }) => { ... return Response.json(...) });
 *
 * Unknown errors are logged in full but returned to the caller as a generic 500.
 */
export function route(handler) {
  return async function wrapped(request, context = {}) {
    const given = request.headers.get("x-request-id");
    const requestId = REQUEST_ID.test(given ?? "") ? given : randomUUID();
    const log = logger.child({ requestId, method: request.method, path: new URL(request.url).pathname });
    const started = Date.now();
    try {
      assertSameOrigin(request);
      const params = context.params ? await context.params : {};
      if (hasNul(request.url) || Object.values(params).some((v) => String(v).includes("\0")))
        throw new ValidationError([
          { path: "", message: "The address contains characters that are not allowed" },
        ]);
      const res = await handler({ request, params, log, requestId });
      res.headers.set("x-request-id", requestId);
      if (serverless() && !SAFE.has(request.method)) keepAlive(afterChange());
      log.info("request", { status: res.status, ms: Date.now() - started });
      return res;
    } catch (e) {
      return errorResponse(e, { log, requestId, started });
    }
  };
}

function errorResponse(e, { log, requestId, started }) {
  const err =
    e instanceof ZodError
      ? new ValidationError(e.issues.map((i) => ({ path: i.path.join("."), message: i.message })))
      : (fromPrisma(e) ?? e);
  const known = err instanceof AppError;
  const status = known ? err.status : 500;
  if (status >= 500) log.error("unhandled error", { err, status, ms: Date.now() - started });
  else log.info("request rejected", { status, code: err.code, ms: Date.now() - started });
  const headers = { "x-request-id": requestId, "Cache-Control": "no-store" };
  if (known && err.retryAfterSeconds) headers["Retry-After"] = String(err.retryAfterSeconds);
  return Response.json(
    {
      error: {
        code: known ? err.code : "internal_error",
        message: known ? err.message : "Something went wrong",
        details: known ? err.details : undefined,
        requestId,
      },
    },
    { status, headers },
  );
}

const MAX_BODY = 1024 * 1024; // files go straight to the storage, so no request to us is larger

/** Read the body, giving up as soon as it is too large, so that nobody can fill the server's memory. */
async function limitedText(request) {
  if (!request.body) return "";
  const parts = [];
  let size = 0;
  for await (const part of request.body) {
    size += part.length;
    if (size > MAX_BODY) throw new AppError("The request is too large", { status: 413, code: "too_large" });
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

/** Parse and validate a JSON body with a Zod schema. Throws ValidationError. */
export async function parseJson(request, schema) {
  let body;
  try {
    body = JSON.parse(dropNul(await limitedText(request)));
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new ValidationError([{ path: "", message: "Body must be valid JSON" }]);
  }
  return schema.parse(body);
}

/** PostgreSQL cannot store the zero character, which some PDFs put into copied text. It means nothing: leave it out. */
const dropNul = (json) => json.replace(/(?<!\\)((?:\\\\)*)\\u0000/g, "$1");

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
/** CSRF defence in depth (cookies are also SameSite=Lax): browsers always send Origin on writes; it must be ours. */
function assertSameOrigin(request) {
  if (SAFE.has(request.method)) return;
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(env().APP_URL).origin)
    throw new ForbiddenError("Cross-origin request blocked");
}

/** Pagination helpers: ?limit=25&cursor=<id> */
export function pageParams(request, max = 100) {
  const u = new URL(request.url).searchParams;
  const limit = Math.min(Math.max(parseInt(u.get("limit") || "25", 10) || 25, 1), max);
  return { limit, cursor: u.get("cursor") || undefined };
}
export function toPage(rows, limit) {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}
/** Prisma args for cursor pagination: spread into findMany(). Fetches limit+1 to detect another page. */
export const pageArgs = ({ limit, cursor }) => ({
  take: limit + 1,
  ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
});

/** Validate URL search params with a Zod schema. */
export function parseQuery(request, schema) {
  return schema.parse(Object.fromEntries(new URL(request.url).searchParams));
}

/** Map expected database errors to safe HTTP errors; anything else stays a 500. */
function fromPrisma(e) {
  if (e?.name !== "PrismaClientKnownRequestError") return null;
  if (e.code === "P2025") return new AppError("Not found", { status: 404, code: "not_found" });
  if (e.code === "P2002") return new AppError("Already exists", { status: 409, code: "conflict" });
  if (e.code === "P2003")
    return new ValidationError([{ path: "", message: "Referenced record does not exist" }]);
  return null;
}

/** Query of the file link endpoints: ?version=2&preview=1 */
export const linkQuery = z.object({
  version: z.coerce.number().int().positive().optional(),
  preview: z
    .enum(["0", "1"])
    .optional()
    .transform((v) => v === "1"),
});

/** An appointment as a calendar file. Never cached: it holds client details. */
export const calendarFile = (ics) =>
  new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="appointment.ics"',
      "Cache-Control": "private, no-store",
    },
  });
