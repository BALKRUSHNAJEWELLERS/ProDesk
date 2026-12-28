// How fast the real build answers with a few years of data in the database (tests/perf/seed.sql).
//
//   E2E_DATABASE_URL=postgresql://…/perf npm run test:perf        an EMPTY database; psql on the PATH
//   PERF_KEEP=1                                                   the database is already filled
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { hash } from "@node-rs/argon2";
import pg from "pg";
import { ORIGIN, startRig } from "../e2e/rig.mjs";

const RUNS = Number(process.env.PERF_RUNS ?? 12);
const LIMIT = { api: 300, page: 800 }; // ms, 95th percentile
const PASSWORD = "correct-horse-battery-staple";
const url = process.env.E2E_DATABASE_URL;

const rig = await startRig();
if (!process.env.PERF_KEEP) {
  const t = Date.now();
  const r = spawnSync(
    "psql",
    [url, "-q", "-v", "ON_ERROR_STOP=1", "-v", `hash=${await hash(PASSWORD)}`, "-f", "tests/perf/seed.sql"],
    { encoding: "utf8" },
  );
  if (r.status) {
    console.error(r.stderr);
    await rig.stop();
    process.exit(1);
  }
  console.log(`Filled the database in ${Date.now() - t} ms`);
}
const sql = new pg.Client({ connectionString: url });
await sql.connect();
if (process.env.PERF_KEEP) await sql.query(`update users set "passwordHash" = $1`, [await hash(PASSWORD)]);
await sql.query("create extension if not exists pg_stat_statements").catch(() => {});
await sql.query("select pg_stat_statements_reset()").catch(() => {});

async function signIn(email) {
  const res = await fetch(`${ORIGIN}/api/auth/login`, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`${email}: ${res.status} ${await res.text()}`);
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}
const who = {
  pro: await signIn("pro1@example.com"),
  client: await signIn("client1@example.com"),
  admin: await signIn("admin@example.com"),
  public: "",
};
const get = async (as, path) => {
  const t = performance.now();
  const res = await fetch(ORIGIN + path, { headers: { cookie: who[as] }, redirect: "manual" });
  const body = await res.text();
  return { ms: performance.now() - t, status: res.status, body };
};
const one = (text) => sql.query(text).then((r) => r.rows[0].id);
const clientId = await one(`select id from client_records where "displayName" = 'Client 1'`);
const talk = await one(`select id from conversations where "clientRecordId" = '${clientId}'`);

/** The address of a page deep in a list: follow the cursor. */
async function deep(as, path, pages = 10) {
  let cursor;
  for (let i = 0; i < pages; i++) {
    const { body } = await get(
      as,
      `${path}${path.includes("?") ? "&" : "?"}limit=100${cursor ? `&cursor=${cursor}` : ""}`,
    );
    cursor = JSON.parse(body).nextCursor ?? cursor;
  }
  return `${path}${path.includes("?") ? "&" : "?"}limit=100&cursor=${cursor}`;
}
const targets = [
  ...[
    "/api/clients",
    "/api/clients?q=company%2015",
    `/api/clients/${clientId}`,
    "/api/tasks",
    "/api/tasks?status=TODO",
    "/api/tasks?q=task%2019",
    "/api/documents",
    "/api/documents?q=document%2019",
    "/api/documents/folders",
    "/api/document-requests",
    "/api/appointments",
    "/api/workspace/consultations",
    "/api/conversations",
    `/api/conversations/${talk}/messages`,
    "/api/activity",
    "/api/notifications",
    "/api/notifications/summary",
    "/api/offline",
  ].map((p) => ["pro", p]),
  ...[
    "/api/portal/documents",
    "/api/portal/tasks",
    "/api/portal/appointments",
    "/api/portal/conversations",
    "/api/notifications",
  ].map((p) => ["client", p]),
  ...[
    "/api/admin/users",
    "/api/admin/users?q=client%2049",
    "/api/admin/professionals",
    "/api/admin/audit-logs",
    "/api/admin/audit-logs?action=file.download",
    "/api/admin/reports",
    "/api/admin/consultations",
  ].map((p) => ["admin", p]),
  ...[
    "/api/professionals",
    "/api/professionals?q=professional%2012",
    "/api/professionals?city=Pune",
    "/api/categories",
  ].map((p) => ["public", p]),
  ["pro", await deep("pro", "/api/tasks")],
  ["pro", await deep("pro", "/api/clients")],
  ["pro", await deep("pro", "/api/documents")],
  ["admin", await deep("admin", "/api/admin/audit-logs")],
  ...["/", "/professionals", "/professionals/professional-1", "/services", "/login"].map((p) => [
    "public",
    p,
  ]),
  ...[
    "",
    "/clients",
    `/clients/${clientId}`,
    "/tasks",
    "/documents",
    "/documents?view=all",
    "/calendar",
    "/appointments",
    "/messages",
    `/messages?c=${talk}`,
    "/reports",
    "/notifications",
    "/consultations",
  ].map((p) => ["pro", `/pro${p}`]),
  ...["", "/documents", "/messages", "/appointments"].map((p) => ["client", `/client${p}`]),
  ...["", "/users", "/professionals", "/audit", "/reports", "/bookings"].map((p) => ["admin", `/admin${p}`]),
];
const pick = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
const rows = [];
for (const [as, path] of targets) {
  await get(as, path); // the first call prepares things
  const times = [];
  let status, size;
  for (let i = 0; i < RUNS; i++) {
    const r = await get(as, path);
    times.push(r.ms);
    status = r.status;
    size = r.body.length;
  }
  times.sort((a, b) => a - b);
  if (process.env.PERF_VERBOSE) console.log(as, path, status, Math.round(times.at(-1)), "ms");
  const p50 = Math.round(pick(times, 0.5));
  const p95 = Math.round(pick(times, 0.95));
  const slow = p95 > LIMIT[path.startsWith("/api") ? "api" : "page"];
  rows.push({
    as,
    path: path.replace(/[\w-]{36}/g, "[id]"),
    status,
    p50,
    p95,
    kB: Math.round(size / 1024),
    slow,
  });
}
// Many people at the same time: a mix of everyday calls
const mix = [
  ["pro", "/api/tasks"],
  ["pro", "/api/clients"],
  ["client", "/api/portal/tasks"],
  ["pro", "/api/notifications/summary"],
  ["public", "/api/professionals"],
  ["pro", "/pro"],
];
const load = [];
const started = performance.now();
await Promise.all(
  Array.from({ length: 25 }, async (_, n) => {
    for (let i = 0; i < 20; i++) load.push(await get(...mix[(n + i) % mix.length]));
  }),
);
const seconds = (performance.now() - started) / 1000;
const all = load.map((r) => r.ms).sort((a, b) => a - b);
const summary = {
  requests: load.length,
  failed: load.filter((r) => r.status !== 200).length,
  perSecond: Math.round(load.length / seconds),
  p50: Math.round(pick(all, 0.5)),
  p95: Math.round(pick(all, 0.95)),
};
console.table(rows.sort((a, b) => b.p95 - a.p95));
console.log("25 at once:", summary);
const { rows: queries } = await sql
  .query(
    `select round(mean_exec_time::numeric, 1) as ms, calls, left(regexp_replace(query, '\\s+', ' ', 'g'), 900) as query
     from pg_stat_statements where query not like '%pg_stat%' and calls > 3 order by mean_exec_time desc limit 12`,
  )
  .catch(() => ({ rows: [] }));
for (const q of queries) console.log(`${q.ms} ms x${q.calls}  ${q.query.replace(/"public"\./g, "")}\n`);
mkdirSync("test-results", { recursive: true });
writeFileSync("test-results/performance.json", JSON.stringify({ at: new Date(), rows, summary }, null, 2));
await sql.end();
await rig.stop();
process.exit(rows.some((r) => r.status !== 200 || r.slow) || summary.failed ? 1 : 0);
