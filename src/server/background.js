import "server-only";
import { after } from "next/server";

/** Hosts such as Vercel stop the process between requests: no timers there, and no connections kept for later. */
export const serverless = () => Boolean(process.env.VERCEL);

/**
 * Work that goes on after the answer has been sent. The host is told about it, because a serverless one would
 * otherwise stop halfway. The promise must handle its own errors.
 */
export function keepAlive(promise) {
  try {
    after(() => promise);
  } catch {
    // Not inside a request (a timer, a script, a test): this process keeps running anyway
  }
}
