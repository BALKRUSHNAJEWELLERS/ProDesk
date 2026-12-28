import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, net, screen } from "electron";
import { HOME, NAME, ORIGIN } from "./config.js";
import { isAppUrl, usableBounds } from "./rules.js";

const file = (name) => fileURLToPath(new URL(name, import.meta.url));
export const ICON = file("icon.png");
const RETRY_MS = 10_000;

export function createWindow(store, { hidden, reopen }) {
  const bounds = usableBounds(store.get("window"), screen.getAllDisplays());
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    ...bounds,
    minWidth: 480,
    minHeight: 480,
    show: false,
    title: NAME,
    icon: ICON,
    backgroundColor: "#f3f7ff",
    webPreferences: {
      preload: file("preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      plugins: true, // the built-in PDF viewer, for previews
      devTools: !app.isPackaged,
      spellcheck: false, // would download dictionaries from Google
      additionalArguments: [`--app-origin=${ORIGIN}`, `--app-version=${app.getVersion()}`],
    },
  });
  // At 125% display scaling the constructor rounds up, and the window would grow at every start
  if (bounds) win.setBounds(bounds);
  if (!hidden) {
    if (store.get("maximized")) win.maximize();
    win.once("ready-to-show", () => win.show());
  }

  // Remember size and position
  let timer;
  const save = () => {
    clearTimeout(timer);
    if (win.isDestroyed()) return;
    if (win.isVisible() && !win.isMinimized()) store.set("maximized", win.isMaximized());
    store.set("window", win.getNormalBounds());
  };
  for (const e of ["resize", "move", "maximize", "unmaximize"])
    win.on(e, () => {
      clearTimeout(timer);
      timer = setTimeout(save, 500);
    });
  win.on("close", save);

  win.on("page-title-updated", (e, title) => {
    e.preventDefault();
    const page = title.split(" | ")[0];
    win.setTitle(page && page !== NAME ? `${page} - ${NAME}` : NAME);
  });

  // No connection: show our own page and return to the wanted one when the server answers again
  const c = win.webContents;
  let retry;
  c.on("did-fail-load", (_e, code, _text, failed, isMainFrame) => {
    if (!isMainFrame || code === -3 || !isAppUrl(failed, ORIGIN)) return; // -3: replaced by another navigation
    win.loadFile(file("offline.html"), { hash: encodeURIComponent(failed) });
    clearInterval(retry);
    retry = setInterval(async () => {
      const ok = await net.fetch(`${ORIGIN}/api/health`).then(
        (r) => r.ok,
        () => false,
      );
      if (!ok || win.isDestroyed() || !c.getURL().startsWith("file:")) return;
      if (win.isVisible()) return win.loadURL(failed);
      // In the tray: a page loaded into a hidden window does not start until the window is shown, so it would raise
      // no alerts. A window that was never shown does not have this problem.
      clearInterval(retry);
      reopen();
    }, RETRY_MS);
  });
  c.on("did-navigate", (_e, now) => isAppUrl(now, ORIGIN) && clearInterval(retry));
  win.on("closed", () => clearInterval(retry));

  c.on("render-process-gone", async (_e, { reason }) => {
    if (reason === "clean-exit" || win.isDestroyed()) return;
    await dialog.showMessageBox(win, {
      type: "error",
      message: "This page stopped working.",
      detail: "Your saved work is safe on the server.",
      buttons: ["Reload"],
    });
    if (!win.isDestroyed()) win.loadURL(HOME);
  });

  win.loadURL(HOME).catch(() => {}); // handled by did-fail-load
  return win;
}

export function showWindow(win, store) {
  if (win.isMinimized()) win.restore();
  else if (!win.isVisible() && store.get("maximized")) win.maximize();
  win.show();
  win.focus();
}
