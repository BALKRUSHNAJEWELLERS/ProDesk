// The only bridge between the web page and the desktop app. Keep it this small: every function added here is
// something a compromised page could call.
const { contextBridge, ipcRenderer } = require("electron");

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

if (location.origin === arg("app-origin"))
  contextBridge.exposeInMainWorld("desktop", {
    version: arg("app-version"),
    /** Save a file from our server or its file storage. Opens a "Save as" window. */
    download: (url) => ipcRenderer.invoke("download", String(url)),
    /** Bring the window to the front, also from the tray. */
    show: () => ipcRenderer.invoke("show"),
  });
