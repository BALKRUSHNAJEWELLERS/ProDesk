import "server-only";
import { serverless } from "../background";
import { env } from "../env";
import { logger } from "../logger";
import { istDate } from "@/lib/dates";
import { deliverDue } from "./deliver";
import { appointmentReminders, dailyDigest } from "./reminders";
import { cleanUp } from "./cleanup";
import { sweepSubscriptions } from "../modules/subscriptions";

const EVERY_MS = 20_000;
const REMINDERS_EVERY_MS = 60_000;
const PLANS_EVERY_MS = 3600_000;
const CLEANUP_EVERY_MS = 3600_000;
const state = (globalThis.__jobs ??= {
  running: null,
  timer: null,
  finishedAt: 0,
  remindedAt: 0,
  plansAt: 0,
  cleanedAt: 0,
  digestDay: null,
});

async function step(name, fn) {
  try {
    return await fn();
  } catch (err) {
    logger.error("background job failed", { job: name, err }); // one failing job must not stop the others
    return null;
  }
}

async function run(now) {
  const out = { reminders: 0, digests: 0, plansEnded: 0, cleaned: 0, deliveries: 0 };
  if (+now - state.remindedAt >= REMINDERS_EVERY_MS) {
    out.reminders = await step("reminders", () => appointmentReminders(now));
    if (out.reminders !== null) state.remindedAt = +now;
    const today = istDate(now);
    if (state.digestDay !== today) {
      out.digests = await step("digest", () => dailyDigest(now));
      if (out.digests) state.digestDay = today; // the notification keys are the real guard; this saves queries
    }
  }
  if (!(+now - state.plansAt < PLANS_EVERY_MS)) {
    out.plansEnded = await step("plans", () => sweepSubscriptions(now));
    if (out.plansEnded !== null) state.plansAt = +now;
  }
  if (!(+now - state.cleanedAt < CLEANUP_EVERY_MS)) {
    out.cleaned = await step("cleanup", () => cleanUp(now));
    if (out.cleaned !== null) state.cleanedAt = +now;
  }
  out.deliveries = await step("delivery", deliverDue);
  state.finishedAt = Date.now();
  if (out.reminders || out.digests || out.plansEnded || out.cleaned || out.deliveries)
    logger.info("background jobs", out);
  return out;
}

/** One pass over all background work. Calls that overlap share the same pass. */
export const runJobs = (now = new Date()) =>
  (state.running ??= run(now).finally(() => {
    state.running = null;
  }));

/** Are reminders and emails still being processed? For the health check: a stopped job is otherwise silent. */
export const jobsAlive = () =>
  !state.timer || Date.now() - Math.max(state.finishedAt, state.startedAt) < 10 * 60_000;

/** Start the timer in this server process (once). Safe with several servers: the database prevents duplicates. */
export function startJobs() {
  if (state.timer || env().JOBS === "external" || serverless()) return; // serverless: see route() in api.js
  state.timer = setInterval(() => runJobs().catch(() => {}), EVERY_MS);
  state.timer.unref();
  state.startedAt = Date.now();
  logger.info("background jobs started");
}
