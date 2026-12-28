// Called once when a server starts. Starts reminders and email/push delivery in the background.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { startJobs } = await import("./server/jobs/runner");
  startJobs();
}
