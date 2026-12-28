// Starts the real app against a small server, next to a second one that plays the attacker.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import electronPath from "electron";
import { _electron } from "playwright-core";

const root = dirname(dirname(fileURLToPath(import.meta.url))); // no trailing backslash: it would escape the quote
const dir = mkdtempSync(join(tmpdir(), "prodesk-test-"));
const profile = join(dir, "profile");
let server, evil, origin, evilOrigin, app, page;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const listen = (s, port = 0) =>
  new Promise((r) => s.listen(port, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));
const handler = (req, res) => {
  if (req.url === "/to-evil") return res.writeHead(302, { location: evilOrigin }).end();
  const name = /^\/file\/(.+)$/.exec(req.url)?.[1];
  if (name)
    return res
      .writeHead(200, {
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename="${name}"`,
      })
      .end("content");
  res.writeHead(200, { "content-type": "text/html" });
  res.end(`<title>${req.url === "/pro" ? "Overview" : "Page"} | Workspace</title><h1>${req.url}</h1>`);
};
const until = async (fn, what) => {
  for (let i = 0; i < 150; i++) {
    if (await fn()) return;
    await wait(100);
  }
  throw new Error(`Timed out: ${what}`);
};

async function start(...args) {
  app = await _electron.launch({
    args: [root, `--user-data-dir=${profile}`, ...args],
    env: { ...process.env, PRODESK_APP_URL: origin },
  });
  // Record what would reach Windows instead of showing it
  await app.evaluate(({ shell, dialog, Notification }) => {
    globalThis.t = { opened: [], dialogs: [], notes: [] };
    shell.openExternal = async (u) => void t.opened.push(u);
    dialog.showMessageBox = async (...a) => (t.dialogs.push(a.at(-1).message), { response: 0 });
    Notification.prototype.show = function () {
      t.notes.push(this.title);
    };
  });
  page = await app.firstWindow();
  await page.waitForLoadState();
}
const main = (fn, arg) => app.evaluate(fn, arg);
const url = () => main(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getURL());
const visible = () => main(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible());
const load = (path) => page.goto(origin + path).catch(() => {});
const exit = async () => {
  const closed = app.waitForEvent("close");
  await main(({ app }) => void setTimeout(() => app.quit(), 50));
  await closed;
};

before(async () => {
  server = http.createServer(handler);
  origin = await listen(server);
  evil = http.createServer((q, r) => r.writeHead(200, { "content-type": "text/html" }).end("<h1>evil</h1>"));
  evilOrigin = await listen(evil);
  await start();
});
after(async () => {
  await app?.close().catch(() => {});
  for (const s of [server, evil]) {
    s.closeAllConnections();
    s.close();
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

test("opens the workspace with a locked-down page", async () => {
  assert.equal(await url(), `${origin}/pro`);
  const seen = await page.evaluate(() => ({
    node: [typeof require, typeof process, typeof module, typeof Buffer],
    bridge: Object.keys(window.desktop).sort(),
  }));
  assert.deepEqual(seen.node, Array(4).fill("undefined"));
  assert.deepEqual(seen.bridge, ["download", "show", "version"]);
  const prefs = await main(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(),
  );
  assert.equal(prefs.contextIsolation, true);
  assert.equal(prefs.nodeIntegration, false);
  assert.equal(prefs.sandbox, true);
  const title = await main(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle());
  assert.equal(title, "Overview - ProDesk");
});

test("cannot navigate, redirect or open a window to another site", async () => {
  await page.evaluate((u) => void (location.href = u), evilOrigin);
  await wait(500);
  assert.equal(await url(), `${origin}/pro`);
  await page.evaluate(() => void (location.href = "/to-evil"));
  await wait(500);
  assert.ok(!(await url()).startsWith(evilOrigin));
  await load("/pro");
  await page.evaluate(() => {
    open("https://meet.example.com/room");
    open("file:///c:/windows/system32/calc.exe");
    open("ms-settings:");
  });
  await until(() => main(() => t.opened.length > 0), "outside link");
  await wait(300);
  assert.deepEqual(await main(() => t.opened), ["https://meet.example.com/room"]);
  assert.equal(await main(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
});

test("frames: no bridge, no foreign HTTP content", async () => {
  await load("/pro");
  const bridge = await page.evaluate(async (evilUrl) => {
    const add = (src) =>
      new Promise((done) => {
        const f = document.createElement("iframe");
        f.onload = () => done(f);
        setTimeout(() => done(f), 1500);
        f.src = src;
        document.body.append(f);
      });
    const own = await add("/inner");
    await add(evilUrl);
    return typeof own.contentWindow.desktop;
  }, evilOrigin);
  assert.equal(bridge, "undefined");
  const urls = page.frames().map((f) => f.url());
  assert.ok(urls.includes(`${origin}/inner`));
  assert.ok(!urls.some((u) => u.startsWith(evilOrigin)), urls.join());
});

test("permissions: notifications yes, camera and location no", async () => {
  const r = await page.evaluate(async () => ({
    notify: await Notification.requestPermission(),
    camera: await navigator.mediaDevices.getUserMedia({ video: true }).then(
      () => "allowed",
      (e) => e.name,
    ),
    location: await new Promise((done) =>
      navigator.geolocation.getCurrentPosition(
        () => done("allowed"),
        (e) => done(e.code),
      ),
    ),
  }));
  assert.deepEqual(r, { notify: "granted", camera: "NotAllowedError", location: 1 });
});

test("downloads: allowed types are saved and marked as from the internet", async () => {
  const saved = join(dir, "return.pdf");
  await main(({ session }, p) => {
    session.defaultSession.prependListener("will-download", (_e, item) => item.setSavePath(p));
  }, saved);
  await page.evaluate((o) => window.desktop.download(`${o}/file/return.pdf`), origin);
  await until(() => main(() => t.notes.includes("Download finished")), "download");
  assert.equal(readFileSync(saved, "utf8"), "content");
  assert.match(readFileSync(`${saved}:Zone.Identifier`, "utf8"), /ZoneId=3/);

  await page.evaluate((o) => window.desktop.download(`${o}/file/setup.exe`), origin);
  await until(() => main(() => t.dialogs.includes("This file was not saved.")), "refusal");
  await assert.rejects(
    page.evaluate(() => window.desktop.download("file:///c:/windows/win.ini")),
    /Not allowed/,
  );
});

test("closing keeps the app in the tray, and it comes back", async () => {
  await main(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await until(async () => !(await visible()), "hide");
  assert.ok((await main(() => t.notes)).includes("ProDesk is still running"));
  await page.evaluate(() => window.desktop.show());
  await until(visible, "show");
});

test("a second start brings the first window forward", async () => {
  await main(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
  const second = spawn(electronPath, [root, `--user-data-dir=${profile}`], {
    env: { ...process.env, PRODESK_APP_URL: origin },
  });
  await new Promise((r) => second.once("exit", r));
  await until(visible, "window after second start");
});

test("menu: every feature is reachable, shortcuts are unique", async () => {
  const items = await main(({ Menu }) =>
    Menu.getApplicationMenu().items.flatMap((m) =>
      m.submenu.items.map((i) => ({ label: i.label, key: i.accelerator })),
    ),
  );
  const labels = items.map((i) => i.label);
  for (const l of [
    "Dashboard",
    "Clients",
    "Documents",
    "Tasks",
    "Calendar",
    "Appointments",
    "Notifications",
    "Services",
    "Reports",
    "Settings",
    "Exit",
  ])
    assert.ok(labels.includes(l), l);
  const keys = items.map((i) => i.key).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length);
  await main(({ Menu }) =>
    Menu.getApplicationMenu()
      .items.flatMap((m) => m.submenu.items)
      .find((i) => i.label === "Tasks")
      .click(),
  );
  await until(async () => (await url()) === `${origin}/pro/tasks`, "menu navigation");
});

test("no connection: shows its own page and returns by itself", async () => {
  const port = server.address().port;
  server.close();
  server.closeAllConnections();
  await load("/pro/clients");
  await until(async () => (await url()).startsWith("file:"), "offline page");
  await page.waitForSelector("#retry[href]");
  assert.equal(await page.evaluate(() => typeof window.desktop), "undefined");
  assert.match(await page.textContent("h1"), /Cannot reach/);
  assert.equal(await page.getAttribute("#retry", "href"), `${origin}/pro/clients`);
  server = http.createServer(handler);
  await listen(server, port);
  await until(async () => (await url()) === `${origin}/pro/clients`, "automatic return");
});

test("remembers the window size after a restart", async () => {
  await main(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setBounds({ x: 60, y: 40, width: 900, height: 600 }),
  );
  await wait(800);
  await exit();
  const saved = JSON.parse(readFileSync(join(profile, "desktop.json"), "utf8")).window;
  assert.deepEqual(saved, { x: 60, y: 40, width: 900, height: 600 });
  await start();
  const b = await main(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getNormalBounds());
  assert.deepEqual(b, saved);
});

test("started by Windows: stays hidden in the tray", async () => {
  await exit();
  await start("--hidden");
  await wait(800);
  assert.equal(await visible(), false);
});
