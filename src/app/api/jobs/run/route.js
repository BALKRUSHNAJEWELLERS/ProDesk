import { createHash, timingSafeEqual } from "node:crypto";
import { route } from "@/server/api";
import { env } from "@/server/env";
import { NotFoundError, UnauthorizedError } from "@/server/errors";
import { runJobs } from "@/server/jobs/runner";

const hash = (s) => createHash("sha256").update(s).digest();

/** For hosts that run no background process: a scheduler calls this every minute with the CRON_SECRET. */
export const POST = route(async ({ request }) => {
  const secret = env().CRON_SECRET;
  if (!secret) throw new NotFoundError();
  const given = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(hash(given), hash(`Bearer ${secret}`))) throw new UnauthorizedError();
  return Response.json(await runJobs());
});
