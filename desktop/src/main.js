import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { app, dialog, ipcMain, Menu, nativeImage, Notification, Tray } from "electron";
import updater from "electron-updater";
import { APP_ID, HOME, NAME, ORIGIN } from "./config.js";
import { handleDownloads } from "./downloads.js";
import { buildMenu, updateLabel } from "./menu.js";
import { canDownloadFrom } from "./rules.js";
import { allowIpc, lockDown } from "./security.js";
import { openStore } from "./store.js";
import { createUpdates } from "./updates.js";
import { createWindow, ICON, showWindow } from "./window.js";

app.setAppUserModelId(APP_ID); // Windows needs it to show notifications and group the taskbar icon
app.enableSandbox();
if (!app.requestSingleInstanceLock()) app.exit(0);
lockDown(ORIGIN);

let win = null;
let tray = null;
let updates = null;
let quitting = false;
let store;

const show = () => win && showWindow(win, store);
const go = (url) => {
  win.loadURL(url).catch(() => {});
  show();
};
const quit = () => {
  quitting = true;
  app.quit();
};

const shown = new Set(); // a notification without a reference can be collected before it is clicked
function notify(title, body, onClick = show) {
  const n = new Notification({ title, body, icon: ICON });
  shown.add(n);
  n.on("click", () => onClick());
  for (const e of ["click", "close", "failed"]) n.on(e, () => shown.delete(n));
  n.show();
}

function log(level, value) {
  const line = `${new Date().toISOString()} ${level} ${value?.stack ?? value}\n`;
  try {
    appendFileSync(join(app.getPath("logs"), "updates.log"), line);
  } catch {}
}

function refreshMenus() {
  const updateState = updates?.state ?? { step: "idle" };
  Menu.setApplicationMenu(buildMenu({ go, quit, store, setTray, updates, updateState }));
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Open ${NAME}`, click: show },
      { label: "Calendar", click: () => go(`${HOME}/calendar`) },
      { label: "Messages", click: () => go(`${HOME}/messages`) },
      { type: "separator" },
      ...(updateState.step === "ready"
        ? [{ label: updateLabel(updateState), click: () => updates.restart() }, { type: "separator" }]
        : []),
      { label: "Exit", click: quit },
    ]),
  );
}

function setTray(on) {
  store.set("tray", on);
  if (on && !tray) {
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
    tray.setToolTip(NAME);
    tray.on("click", show);
  } else if (!on) {
    tray?.destroy();
    tray = null;
  }
  refreshMenus();
}

function startUpdates() {
  if (!app.isPackaged) return; // nothing to update when run from source
  updates = createUpdates({
    autoUpdater: updater.autoUpdater,
    notify,
    ask: async (options) => {
      show();
      return (await dialog.showMessageBox(win, { title: NAME, noLink: true, ...options })).response;
    },
    beforeRestart: () => (quitting = true),
    onChange: refreshMenus,
    log: Object.fromEntries(["info", "warn", "error"].map((l) => [l, (v) => log(l, v)])),
  });
  updates.start();
  const last = store.get("version");
  if (last && last !== app.getVersion()) notify("Updated", `${NAME} is now version ${app.getVersion()}.`);
  store.set("version", app.getVersion());
}

function openWindow({ hidden }) {
  const old = win;
  const w = createWindow(store, { hidden, reopen: () => openWindow({ hidden: true }) });
  win = w;
  old?.destroy();
  w.on("close", (e) => {
    if (quitting || !store.get("tray")) return;
    e.preventDefault();
    w.hide();
    if (store.get("trayExplained")) return;
    store.set("trayExplained", true);
    notify(`${NAME} is still running`, "Reminders keep coming. Use the icon near the clock to open or exit.");
  });
  w.on("query-session-end", () => (quitting = true)); // never hold up a Windows shutdown
  w.on("closed", () => {
    if (win === w) win = null;
  });
}

app.on("second-instance", show);
app.on("before-quit", () => (quitting = true));
app.on("window-all-closed", () => app.quit());

app.whenReady().then(() => {
  store = openStore(join(app.getPath("userData"), "desktop.json"), { tray: true, trayExplained: false });
  app.setAboutPanelOptions({
    applicationName: NAME,
    applicationVersion: app.getVersion(),
    copyright: `Connected to ${new URL(ORIGIN).host}`,
    iconPath: ICON,
  });

  allowIpc(ipcMain, ORIGIN, {
    download: (contents, url) => {
      if (typeof url !== "string" || !canDownloadFrom(url, ORIGIN)) throw new Error("Not allowed");
      contents.downloadURL(url);
    },
    show,
  });
  handleDownloads({ getWindow: () => win, notify });

  // Started by Windows at sign-in: stay in the tray, if there is one
  openWindow({ hidden: process.argv.includes("--hidden") && store.get("tray") });
  setTray(store.get("tray"));
  startUpdates();
});
