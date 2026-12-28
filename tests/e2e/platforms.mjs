// One account on three platforms at the same time: website, installed web app (PWA) and Windows app (Electron).
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron, chromium, devices } from "playwright-core";
import { ORIGIN, ROOT, until } from "./rig.mjs";

export default async function platforms({
  rig,
  pro: web,
  proMail,
  PASSWORD,
  logIn,
  go,
  step,
  taskTitle,
  see,
}) {
  const dir = mkdtempSync(join(tmpdir(), "prodesk-e2e-"));
  const electronPath = createRequire(join(ROOT, "desktop/package.json"))("electron");
  let phone, pwa, app, desktop;
  const sees = (page, path, text) =>
    until(
      async () => {
        await go(page, path);
        return page.getByText(text).count();
      },
      `"${text}" on ${path}`,
      30_000,
    );
  const addTask = async (page, title) => {
    await go(page, "/pro/tasks");
    const form = page.locator("form", { has: page.getByRole("button", { name: "Add task" }) });
    await form.getByLabel("Task", { exact: true }).fill(title);
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/tasks") && r.status() === 201),
      form.getByRole("button", { name: "Add task" }).click(),
    ]);
    await sees(page, "/pro/tasks", title);
  };

  await step("the same account signs in on the installed web app and the Windows app", async () => {
    phone = await chromium.launchPersistentContext(join(dir, "phone"), {
      channel: "msedge",
      ...devices["Pixel 7"],
      defaultBrowserType: undefined,
    });
    pwa = phone.pages()[0] ?? (await phone.newPage());
    pwa.setDefaultTimeout(12_000);
    // Opened from the home screen
    const cdp = await phone.newCDPSession(pwa);
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "display-mode", value: "standalone" }],
    });
    await logIn(pwa, proMail);
    await until(
      () =>
        pwa.evaluate(
          async () => (await navigator.serviceWorker.getRegistration())?.active?.state === "activated",
        ),
      "the service worker",
    );
    app = await _electron.launch({
      executablePath: electronPath,
      args: [join(ROOT, "desktop"), `--user-data-dir=${join(dir, "desktop")}`],
      env: { ...process.env, PRODESK_APP_URL: ORIGIN },
    });
    desktop = await app.firstWindow();
    desktop.setDefaultTimeout(12_000);
    await desktop.waitForURL(/login/);
    await desktop.getByLabel("Email").fill(proMail);
    await desktop.getByLabel("Password").fill(PASSWORD);
    await desktop.getByRole("button", { name: "Log in" }).click();
    await desktop.waitForURL(/\/pro$/);
  });

  await step("all three show the records made on the website", async () => {
    for (const page of [web, pwa, desktop]) {
      await sees(page, "/pro/clients", "Ravi Patel");
      await sees(page, "/pro/documents?view=all", /gst-return\.pdf|Ravi Patel/);
      await sees(page, "/pro/tasks?view=done", taskTitle);
    }
  });

  await step("a record made on any platform appears on the other two", async () => {
    const made = [
      [web, "Made on the website"],
      [pwa, "Made in the web app"],
      [desktop, "Made in the Windows app"],
    ];
    for (const [page, title] of made) await addTask(page, title);
    for (const [page] of made) for (const [, title] of made) await sees(page, "/pro/tasks", title);
  });

  await step("a change on one platform is what the others show", async () => {
    await go(desktop, "/pro/tasks");
    await Promise.all([
      desktop.waitForResponse((r) => r.request().method() === "PATCH" && r.ok()),
      desktop.getByLabel("Status of Made on the website").selectOption("IN_PROGRESS"),
    ]);
    for (const page of [web, pwa])
      await until(async () => {
        await go(page, "/pro/tasks");
        return (await page.getByLabel("Status of Made on the website").inputValue()) === "IN_PROGRESS";
      }, "the new status");
  });

  await step("work prepared on the phone without a connection reaches the others", async () => {
    await go(pwa, "/pro/settings");
    const choice = pwa.getByLabel("Use without internet");
    await until(() => choice.isEnabled(), "the offline setting");
    await choice.check();
    await see(pwa, /Last saved/);
    await go(pwa, "/pro");
    await until(
      () => pwa.evaluate(() => navigator.serviceWorker.controller && localStorage.getItem("offline-person")),
      "the offline copy",
    );
    await pwa.waitForTimeout(2500);
    await rig.down();
    try {
      await pwa.goto(`${ORIGIN}/pro/tasks`);
      await pwa.getByText("You are offline").waitFor();
      await pwa.getByText("Made in the Windows app").waitFor();
      await pwa.getByRole("button", { name: "New task" }).click();
      await pwa.getByLabel("Task").first().fill("Prepared on the train");
      await pwa.getByRole("button", { name: "Add task" }).click();
      await pwa.getByText("Waiting to be sent", { exact: true }).first().waitFor();
    } finally {
      await rig.up();
    }
    for (const page of [web, desktop])
      await until(
        async () => {
          await go(page, "/pro/tasks");
          return page.getByText("Prepared on the train").count();
        },
        "the task from the phone",
        40_000,
      );
  });

  await step("logging out on one platform leaves the others signed in and clears the phone", async () => {
    await go(pwa, "/pro");
    await pwa.getByRole("button", { name: "Log out" }).first().click();
    await pwa.waitForURL(/login|\/$/);
    const left = await pwa.evaluate(async () => {
      let rows = 0;
      for (const { name } of await indexedDB.databases()) {
        const db = await new Promise((r) => (indexedDB.open(name).onsuccess = (e) => r(e.target.result)));
        for (const s of db.objectStoreNames)
          rows += await new Promise(
            (r) => (db.transaction(s).objectStore(s).count().onsuccess = (e) => r(e.target.result)),
          );
        db.close();
      }
      return rows;
    });
    if (left) throw new Error(`${left} rows are still on the phone`);
    await sees(web, "/pro/tasks", "Prepared on the train");
    await sees(desktop, "/pro/tasks", "Prepared on the train");
  });

  await step("the Windows app gives web pages no access to the computer", async () => {
    const found = await desktop.evaluate(() => ({
      node: typeof process + typeof require,
      bridge: Object.keys(window.desktop).sort().join(),
    }));
    if (found.node !== "undefinedundefined" || found.bridge !== "download,show,version")
      throw new Error(JSON.stringify(found));
  });

  await phone?.close();
  await app?.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
