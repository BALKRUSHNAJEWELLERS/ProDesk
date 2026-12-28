// The whole service from registration to completion, through the real screens in a real browser (Microsoft Edge),
// followed by the same account in the Windows app and in the installed web app.
//
//   npm run build
//   $env:E2E_DATABASE_URL = "postgresql://..."; npm run test:e2e
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { ORIGIN, startRig, until } from "./rig.mjs";

const PASSWORD = "correct-horse-battery-staple";
const run = Date.now().toString(36);
const mail = (who) => `${who}-${run}@example.com`;
const PDF = (text) => Buffer.from(`%PDF-1.4\n% ${text}\n%%EOF\n`);
const pdf = (name, text = name) => ({ name, mimeType: "application/pdf", buffer: PDF(text) });
const OUT = "test-results";
mkdirSync(OUT, { recursive: true });

const results = [];
let failed = false;
const pages = new Map();
async function step(name, fn) {
  if (failed) return;
  const t = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t });
    console.log(`ok    ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    failed = true;
    results.push({ name, ok: false, error: e.message });
    console.log(`FAIL  ${name}\n${e.message.slice(0, 1500)}`);
    for (const [who, p] of pages) {
      await p.screenshot({ path: `${OUT}/failed-${who}.png`, fullPage: true }).catch(() => {});
      console.log(
        `--- ${who}: ${p.url()}\n${(
          await p
            .locator("body")
            .innerText()
            .catch(() => "")
        ).slice(0, 1800)}`,
      );
    }
  }
}

const rig = await startRig();
const browser = await chromium.launch({ channel: "msedge" });
const problems = [];
async function person(who, options) {
  const context = await browser.newContext({ timezoneId: "Asia/Kolkata", locale: "en-IN", ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on("pageerror", (e) => problems.push(`${who} ${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && problems.push(`${who} ${page.url()}: ${m.text()}`));
  page.on("dialog", (d) => d.accept());
  pages.set(who, page);
  return page;
}
const go = (page, path) => page.goto(ORIGIN + path, { waitUntil: "load" });
/** Pick a file once the page reacts to it: a script is faster than any person. */
async function pick(input, file) {
  await until(
    () => input.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps"))),
    "the upload field to work",
  );
  await input.setInputFiles(file);
}
const see = (page, text) => page.getByText(text).first().waitFor();
async function logIn(page, email, password = PASSWORD) {
  await go(page, "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/(client|pro|admin)$/);
}

const admin = await person("admin");
const pro = await person("pro");
const client = await person("client");
const proMail = mail("pro");
const clientMail = mail("client");
let taskTitle, bookingDay;

await step("administrator is created on the server only", async () => {
  rig.node(["prisma/create-admin.mjs"], {
    ADMIN_EMAIL: mail("admin"),
    ADMIN_NAME: "E2E Admin",
    ADMIN_PASSWORD: PASSWORD,
  });
  await logIn(admin, mail("admin"));
});

await step("professional registers and confirms the email address", async () => {
  await go(pro, "/register");
  await pro.getByText("I am a professional").click();
  await pro.getByLabel("Full name").fill("Meera Joshi");
  await pro.getByLabel("Email").fill(proMail);
  await pro.getByLabel("Mobile number").fill("98765 43210");
  await pro.getByLabel("City").fill("Pune");
  await pro.getByLabel("Professional category").selectOption({ label: "Chartered Accountant" });
  await pro.getByLabel("Qualifications").fill("B.Com, ACA");
  await pro.getByLabel("Years of experience").fill("9");
  await pro.getByLabel("Registration body").fill("ICAI");
  await pro.getByLabel("Registration number").fill("402118");
  await pro.getByLabel("Password").fill(PASSWORD);
  await pro.getByRole("checkbox").last().check();
  await pro.getByRole("button", { name: /create/i }).click();
  await pro.goto(await rig.mailLink(proMail, "verify-email"));
  await see(pro, "Email verified");
  await logIn(pro, proMail);
});

await step("an unverified professional is not in the public directory", async () => {
  const r = await fetch(`${ORIGIN}/api/professionals?q=Meera%20Joshi`).then((x) => x.json());
  if (r.items.some((p) => p.name === "Meera Joshi")) throw new Error("listed too early");
});

await step("professional sends documents for verification, administrator approves", async () => {
  await go(pro, "/pro/settings");
  await pick(pro.locator("input[type=file][name=files]"), pdf("certificate.pdf"));
  await pro.getByRole("button", { name: /submit for verification/i }).click();
  await see(pro, "Your documents are in the queue");
  await go(admin, "/admin/verification");
  await admin
    .getByRole("link", { name: /Meera Joshi/ })
    .first()
    .click();
  await admin.waitForURL(/verification\/.+/);
  for (const box of await admin.getByRole("checkbox").all()) await box.check();
  await admin.getByRole("button", { name: /^approve/i }).click();
  await admin.getByRole("button", { name: "Withdraw verification" }).waitFor();
});

await step("professional publishes the profile, a service and opening hours", async () => {
  await go(pro, "/pro/settings");
  await pro.getByLabel("Headline").fill("GST and income tax for small businesses");
  await pro.getByLabel(/List my profile/).check();
  await pro.getByRole("button", { name: "Save profile" }).click();
  await pro.getByText("Saved", { exact: true }).waitFor();
  await go(pro, "/pro/availability");
  for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"])
    await pro
      .getByRole("button", { name: new RegExp(`Add hours on ${day}|Add hours on ${day.slice(0, 3)}`) })
      .click();
  await pro.getByRole("button", { name: /^save/i }).first().click();
  await see(pro, "Hours saved");
});

await step("client registers and confirms the email address", async () => {
  await go(client, "/register");
  await client.getByLabel("Full name").fill("Ravi Patel");
  await client.getByLabel("Email").fill(clientMail);
  await client.getByLabel("Mobile number").fill("9123456780");
  await client.getByLabel("City").fill("Pune");
  await client.getByLabel("Password").fill(PASSWORD);
  await client.getByRole("checkbox").last().check();
  await client.getByRole("button", { name: /create/i }).click();
  await client.goto(await rig.mailLink(clientMail, "verify-email"));
  await see(client, "Email verified");
  await logIn(client, clientMail);
});

await step("client finds the professional and asks for a consultation", async () => {
  await until(
    async () => {
      await go(client, "/professionals?q=Meera");
      return client.getByText("Meera Joshi").count();
    },
    "the profile in the directory",
    90_000,
  );
  await client
    .getByRole("link", { name: /Meera Joshi|View profile/ })
    .first()
    .click();
  await client.waitForURL(/professionals\/.+/);
  const times = client.getByRole("group", { name: /^Times on/ });
  await times.getByRole("button").first().click();
  bookingDay = await times.getAttribute("aria-label");
  await client.getByLabel("Message (optional)").fill("I need help with my GST returns.");
  await client.getByRole("button", { name: "Request consultation" }).click();
  await see(client, "Request sent.");
  await go(client, "/client/consultations");
  await see(client, "Meera Joshi");
});

await step("professional accepts; the client record and the appointment appear", async () => {
  await go(pro, "/pro/consultations");
  await see(pro, "Ravi Patel");
  await pro
    .getByRole("button", { name: /^accept/i })
    .first()
    .click();
  const confirm = pro.locator("form").getByRole("button", { name: /accept|send|confirm/i });
  if (await confirm.count()) await confirm.first().click();
  await see(pro, /accepted/i);
  await go(pro, "/pro/clients");
  await see(pro, "Ravi Patel");
  await go(client, "/client/appointments");
  await see(client, /Meera Joshi/);
});

await step("professional asks for a document, client uploads it, an infected file is refused", async () => {
  await go(pro, "/pro/documents?view=requests");
  const form = pro.locator("form", { has: pro.getByLabel("Anything else") }).first();
  await form.getByLabel("Client").selectOption({ label: "Ravi Patel" });
  await form.getByLabel("Anything else").fill("Bank statement");
  await form.getByRole("button", { name: "Send request" }).click();
  await until(async () => {
    await go(client, "/client/document-requests");
    return client.getByText("Bank statement").count();
  }, "the request at the client");
  const row = client.locator("input[type=file]").first();
  await pick(row, pdf("virus.pdf", "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"));
  await see(client, /virus/i);
  await pick(client.locator("input[type=file]").first(), pdf("statement.pdf", "statement"));
  await see(client, "You are all caught up.");
  await until(async () => {
    await go(client, "/client/documents");
    return client.getByText(/Bank statement/).count();
  }, "the uploaded document");
});

await step("professional opens and approves the document", async () => {
  await go(pro, "/pro/documents?view=review");
  await pro
    .getByRole("link", { name: /Bank statement/ })
    .first()
    .click();
  await pro.waitForURL(/documents\/.+/);
  const [download] = await Promise.all([
    pro.waitForEvent("download"),
    pro.getByRole("button", { name: "Download" }).first().click(),
  ]);
  const { readFileSync } = await import("node:fs");
  if (!readFileSync(await download.path(), "utf8").includes("statement")) throw new Error("wrong content");
  await pro.getByRole("button", { name: "Approve" }).click();
  await see(pro, /approved/i);
});

await step("work is planned and the client can follow it", async () => {
  taskTitle = `Prepare GSTR-3B ${run}`;
  await go(pro, "/pro/tasks");
  const form = pro.locator("form", { has: pro.getByRole("button", { name: "Add task" }) });
  await form.getByLabel("Task", { exact: true }).fill(taskTitle);
  await form.getByLabel(/^Client$/).selectOption({ label: "Ravi Patel" });
  await form.getByLabel("Show to client").check();
  await Promise.all([
    pro.waitForResponse((r) => r.url().endsWith("/api/tasks") && r.status() === 201),
    form.getByRole("button", { name: "Add task" }).click(),
  ]);
  await until(async () => {
    await go(pro, "/pro/tasks");
    return pro.getByText(taskTitle).count();
  }, "the new task");
  await go(client, "/client");
  await see(client, taskTitle);
});

await step("both write to each other", async () => {
  await go(client, "/client/messages");
  await client.getByRole("link", { name: "New message" }).click();
  await client.getByLabel("Message", { exact: true }).fill("Is everything complete?");
  await client
    .locator("form", { has: client.getByLabel("To") })
    .getByRole("button")
    .click();
  await client.waitForURL(/messages\?c=/);
  await see(client, "Is everything complete?");
  await go(pro, "/pro/messages");
  if (!(await pro.getByLabel("Your message").count()))
    await pro.getByRole("link", { name: /Ravi/ }).first().click();
  await see(pro, "Is everything complete?");
  await pro.getByLabel("Your message").fill("Yes, I will file today.");
  await pro.getByRole("button", { name: "Send" }).click();
  await until(
    () => client.getByText("Yes, I will file today.").count(),
    "the answer without reloading",
    40_000,
  );
});

await step("the result is shared, the work is completed and the client sees both", async () => {
  await go(pro, "/pro/documents");
  const form = pro.locator("form", { has: pro.getByLabel("Files") }).first();
  await pick(form.getByLabel("Files"), pdf("gst-return.pdf", "result"));
  await form.getByLabel("Client").selectOption({ label: "Ravi Patel" });
  await form.getByLabel("Share with the client").check();
  await form.getByRole("button", { name: /^upload/i }).click();
  await until(() => pro.getByText("1 file added.").count(), "the uploaded result");
  await until(async () => {
    await go(client, "/client/documents");
    return client.getByText(/gst-return/).count();
  }, "the shared result");
  await go(pro, "/pro/tasks");
  await Promise.all([
    pro.waitForResponse((r) => r.request().method() === "PATCH" && r.ok()),
    pro.getByLabel(`Status of ${taskTitle}`).selectOption("DONE"),
  ]);
  await until(async () => {
    const r = await client.request.get(`${ORIGIN}/api/portal/tasks`);
    return (await r.json()).items.some((t) => t.title === taskTitle && t.status === "DONE");
  }, "the finished task at the client");
});

await step("administrator sees numbers and the audit trail, not the work", async () => {
  await go(admin, "/admin/reports");
  await go(admin, "/admin/audit");
  await see(admin, /file\.download|admin\.|verification/);
  const text = await admin.locator("body").innerText();
  if (text.includes("Bank statement") || text.includes(taskTitle))
    throw new Error("work is visible to the admin");
});

await step("every page of every role opens without an error", async () => {
  let opened = 0;
  for (const [page, start] of [
    [client, "/"],
    [client, "/client"],
    [pro, "/pro"],
    [admin, "/admin"],
  ]) {
    // Everything reachable in two clicks, one page of each kind
    const seen = new Set();
    let next = [start];
    for (let depth = 0; depth < 3; depth++) {
      const found = [];
      for (const path of next) {
        const kind = path.replace(/[\w-]{36}/g, "[id]").replace(/=[^&]*/g, "=");
        if (seen.has(kind)) continue;
        seen.add(kind);
        const res = await go(page, path);
        const text = await page.locator("body").innerText();
        if (res.status() >= 400 || /something went wrong|page not found/i.test(text))
          throw new Error(`${path}: ${res.status()} ${text.slice(0, 200)}`);
        opened++;
        found.push(
          ...(await page.locator("a[href^='/']").evaluateAll((l) => l.map((x) => x.getAttribute("href")))),
        );
      }
      next = [...new Set(found)].filter(
        (h) =>
          !/^\/api|#/.test(h) &&
          (start === "/" ? !/^\/(client|pro|admin|login|register)\b/.test(h) : h.startsWith(start)),
      );
    }
  }
  console.log(`      ${opened} pages`);
  if (opened < 60) throw new Error(`only ${opened} pages found`);
});

await step("forgotten password: the old one stops working and other devices are signed out", async () => {
  const second = await person("client-2");
  await go(second, "/forgot-password");
  await second.getByLabel("Email").fill(clientMail);
  await second.getByRole("button").last().click();
  await second.goto(await rig.mailLink(clientMail, "reset-password"));
  await second.getByLabel("New password").fill(`${PASSWORD}-new`);
  await second.locator("form").getByRole("button").click();
  await until(
    async () => (await second.getByText(/changed|updated|log in/i).count()) > 0,
    "the confirmation",
  );
  const old = await client.request.get(`${ORIGIN}/api/auth/me`);
  if (old.status() !== 401) throw new Error(`the earlier session still works: ${old.status()}`);
  await logIn(second, clientMail, `${PASSWORD}-new`);
});

const shared = { rig, browser, pro, proMail, PASSWORD, person, logIn, go, step, taskTitle, see };
if (!failed && !process.env.E2E_SKIP_PLATFORMS) await (await import("./platforms.mjs")).default(shared);

if (!failed) await (await import("./recovery.mjs")).default(shared);

const errors = rig.errors();
await browser.close();
await rig.stop();
const noise = problems.filter((p) => !/401|403|422|503|Failed to load resource/.test(p));
console.log(`\nServer errors: ${errors.length}`, ...errors.slice(0, 5).map((e) => `\n  ${e.slice(0, 400)}`));
console.log(
  `Errors in the pages: ${noise.length}`,
  ...noise.slice(0, 8).map((e) => `\n  ${e.slice(0, 300)}`),
);
writeFileSync(
  `${OUT}/journey.json`,
  JSON.stringify({ at: new Date(), results, errors, pages: noise }, null, 2),
);
process.exit(failed || errors.length || noise.length ? 1 : 0);
