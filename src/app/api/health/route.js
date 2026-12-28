import { connection } from "next/server";
import { db } from "@/server/db";
import { route } from "@/server/api";
import { jobsAlive } from "@/server/jobs/runner";

// Is the server up, can it reach its database, and do its background jobs run? For uptime monitors. Never leaks error details.
export const GET = route(async ({ log }) => {
  await connection(); // opt out of prerendering
  let database = "down";
  try {
    await db().$queryRaw`SELECT 1`;
    database = "up";
  } catch (err) {
    log.error("health: database check failed", { err });
  }
  const jobs = jobsAlive() ? "running" : "stopped";
  const ok = database === "up" && jobs === "running";
  return Response.json(
    { status: ok ? "ok" : "degraded", database, jobs, time: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
});
