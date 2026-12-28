// How the pages feel on a middling phone: slow 4G and a processor four times slower than this one.
// Also times a 25 MB upload through a signed link. Needs the filled database of measure.mjs.
//
//   E2E_DATABASE_URL=postgresql://…/perf node tests/perf/pages.mjs
import { writeFileSync } from "node:fs";
import { hash } from "@node-rs/argon2";
import pg from "pg";
import { chromium, devices } from "playwright-core";
import { ORIGIN, startRig } from "../e2e/rig.mjs";

const PASSWORD = "correct-horse-battery-staple";
const rig = await startRig();
const sql = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL });
await sql.connect();
await sql.query(
  `update users set "passwordHash" = $1 where email in ('pro1@example.com', 'pro2@example.com')`,
  [await hash(PASSWORD)],
);
await sql.end();
const browser = await chromium.launch({ channel: "msedge" });
const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];

async function visit(context, path) {
  const page = await context.newPage();
  page.on("crash", () => console.log("crashed:", path));
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  let bytes = 0;
  cdp.on("Network.loadingFinished", (e) => (bytes += e.encodedDataLength));
  await page.addInitScript(() => {
    window.seen = { lcp: 0, cls: 0, blocked: 0 };
    const watch = (type, fn) =>
      new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true });
    watch("largest-contentful-paint", (x) => (window.seen.lcp = x.startTime));
    watch("layout-shift", (x) => !x.hadRecentInput && (window.seen.cls += x.value));
    watch("longtask", (x) => (window.seen.blocked += Math.max(0, x.duration - 50)));
  });
  await page.goto(ORIGIN + path, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => ({
    ...window.seen,
    fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
  }));
  await page.close();
  return {
    path,
    fcp: Math.round(r.fcp),
    lcp: Math.round(r.lcp),
    cls: +r.cls.toFixed(3),
    blocked: Math.round(r.blocked),
    kB: Math.round(bytes / 1024),
  };
}
const visitor = await browser.newContext({ ...phone, serviceWorkers: "block" });
async function signedIn(email) {
  const context = await browser.newContext({ ...phone, serviceWorkers: "block" });
  const login = await context.request.post(`${ORIGIN}/api/auth/login`, {
    headers: { origin: ORIGIN },
    data: { email, password: PASSWORD },
  });
  if (!login.ok()) throw new Error(`sign-in: ${login.status()}`);
  return context;
}
const pro = await signedIn("pro2@example.com"); // about 80 clients
const large = await signedIn("pro1@example.com"); // 2,000 clients
const rows = [];
for (const path of ["/", "/professionals", "/professionals/professional-1", "/services", "/login"])
  rows.push(await visit(visitor, path));
for (const path of ["/pro", "/pro/clients", "/pro/tasks", "/pro/documents"])
  rows.push(await visit(pro, path));
rows.push({ ...(await visit(large, "/pro/tasks")), path: "/pro/tasks (2,000 clients)" });
console.table(rows);

// 25 MB, the largest file allowed: register, send to the storage, check and scan
const content = Buffer.alloc(25 * 1024 * 1024 - 100, " ");
content.write("%PDF-1.4\n");
const post = async (path, data) => {
  const r = await pro.request.post(ORIGIN + path, { headers: { origin: ORIGIN }, data });
  if (!r.ok()) throw new Error(`${path}: ${r.status()} ${await r.text()}`);
  return r.json();
};
const t = performance.now();
const { file, upload } = await post("/api/files", {
  filename: "large.pdf",
  mimeType: "application/pdf",
  size: content.length,
  purpose: "document",
});
const sent = performance.now();
const put = await fetch(upload.url, { method: upload.method, headers: upload.headers, body: content });
if (!put.ok) throw new Error(`storage: ${put.status}`);
const stored = performance.now();
await post(`/api/files/${file.id}/complete`, {});
const upload25 = {
  registerMs: Math.round(sent - t),
  sendMs: Math.round(stored - sent),
  checkMs: Math.round(performance.now() - stored),
};
console.log("25 MB upload:", upload25);
writeFileSync("test-results/pages.json", JSON.stringify({ at: new Date(), rows, upload25 }, null, 2));
await browser.close();
await rig.stop();
process.exit(rows.some((r) => (r.lcp > 4000 && !r.path.includes("2,000")) || r.cls > 0.1) ? 1 : 0);
