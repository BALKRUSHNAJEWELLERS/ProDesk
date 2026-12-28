import "server-only";

// Minimal structured JSON logger. One line per event, safe to ship to any log platform.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const SENSITIVE = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|session/i;

/** Recursively replace values of sensitive-looking keys. Depth-limited; never throws. */
export function redact(value, depth = 0) {
  if (depth > 4 || value == null) return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, SENSITIVE.test(k) ? "[REDACTED]" : redact(v, depth + 1)]),
    );
  }
  return value;
}

function serializeError(err) {
  if (!(err instanceof Error)) return err;
  return { name: err.name, message: err.message, code: err.code, stack: err.stack };
}

function threshold() {
  const configured = process.env.LOG_LEVEL;
  if (configured && LEVELS[configured]) return LEVELS[configured];
  return process.env.NODE_ENV === "production" ? LEVELS.info : LEVELS.debug;
}

// Tell a person about errors, at most once in five minutes. Only the message and request id leave the server.
const ALERT_EVERY_MS = 5 * 60_000;
const alerts = (globalThis.__alerts ??= { sentAt: 0, skipped: 0 });
function alert(msg, { requestId, path, job } = {}) {
  const url = process.env.ALERT_WEBHOOK_URL;
  if (!url) return;
  if (Date.now() - alerts.sentAt < ALERT_EVERY_MS) return void (alerts.skipped += 1);
  const more = alerts.skipped ? ` (and ${alerts.skipped} more errors since the last alert)` : "";
  Object.assign(alerts, { sentAt: Date.now(), skipped: 0 });
  const text =
    [`Error: ${msg}`, path ?? job, requestId && `request ${requestId}`].filter(Boolean).join(" | ") + more;
  fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {}); // never let reporting a problem cause another
}

function write(level, msg, fields = {}) {
  if (LEVELS[level] < threshold()) return;
  const { err, ...rest } = fields;
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    msg,
    ...redact(rest),
    ...(err ? { err: serializeError(err) } : {}),
  });
  if (level === "error") alert(msg, rest);
  (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line);
}

export const logger = {
  debug: (msg, f) => write("debug", msg, f),
  info: (msg, f) => write("info", msg, f),
  warn: (msg, f) => write("warn", msg, f),
  error: (msg, f) => write("error", msg, f),
  /** Child logger with fixed fields (e.g. requestId). */
  child(base) {
    return Object.fromEntries(
      Object.keys(LEVELS).map((l) => [l, (msg, f) => write(l, msg, { ...base, ...f })]),
    );
  },
};
