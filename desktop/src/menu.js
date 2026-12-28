import { app, Menu } from "electron";
import { NAME, ORIGIN } from "./config.js";

const PLACES = [
  ["Dashboard", "/pro", "Ctrl+1"],
  ["Clients", "/pro/clients", "Ctrl+2"],
  ["Documents", "/pro/documents", "Ctrl+3"],
  ["Tasks", "/pro/tasks", "Ctrl+4"],
  ["Calendar", "/pro/calendar", "Ctrl+5"],
  ["Appointments", "/pro/appointments", "Ctrl+6"],
  ["Messages", "/pro/messages", "Ctrl+7"],
  ["Services", "/pro/services", "Ctrl+8"],
  ["Reports", "/pro/reports", "Ctrl+9"],
  ["Notifications", "/pro/notifications"],
];

export const updateLabel = ({ step, version, percent }) =>
  ({
    idle: "Check for updates…",
    checking: "Checking for updates…",
    downloading: `Downloading version ${version} (${percent}%)`,
    ready: `Restart to install version ${version}…`,
  })[step];

export function buildMenu({ go, quit, store, setTray, updates, updateState }) {
  const item = ([label, path, accelerator]) => ({ label, accelerator, click: () => go(ORIGIN + path) });
  const startsWithWindows = app.isPackaged && app.getLoginItemSettings({ args: ["--hidden"] }).openAtLogin;
  return Menu.buildFromTemplate([
    {
      label: "&File",
      submenu: [
        item(["New client", "/pro/clients/new", "Ctrl+N"]),
        item(["New appointment", "/pro/appointments#new", "Ctrl+Shift+N"]),
        { type: "separator" },
        item(["Settings", "/pro/settings", "Ctrl+,"]),
        {
          label: "Keep running in the tray when closed",
          type: "checkbox",
          checked: store.get("tray"),
          click: (i) => setTray(i.checked),
        },
        {
          label: "Start with Windows",
          type: "checkbox",
          enabled: app.isPackaged,
          checked: startsWithWindows,
          click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked, args: ["--hidden"] }),
        },
        { type: "separator" },
        { label: "Exit", accelerator: "Ctrl+Q", click: quit },
      ],
    },
    {
      label: "&Edit",
      submenu: ["undo", "redo", null, "cut", "copy", "paste", "pasteAndMatchStyle", null, "selectAll"].map(
        (role) => (role ? { role } : { type: "separator" }),
      ),
    },
    { label: "&Go", submenu: PLACES.map(item) },
    {
      label: "&View",
      submenu: [
        { role: "reload" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" }]),
      ],
    },
    {
      label: "&Window",
      submenu: [
        { role: "minimize" },
        {
          label: "Maximize or restore",
          click: (_i, win) => win && (win.isMaximized() ? win.unmaximize() : win.maximize()),
        },
        { label: "Close", accelerator: "Ctrl+W", click: (_i, win) => win?.close() },
      ],
    },
    {
      label: "&Help",
      submenu: [
        {
          label: updates ? updateLabel(updateState) : "Updates are off in development",
          enabled: Boolean(updates) && ["idle", "ready"].includes(updateState.step),
          click: () => updates.check({ byUser: true }),
        },
        { type: "separator" },
        { label: `About ${NAME}`, click: () => app.showAboutPanel() },
      ],
    },
  ]);
}
