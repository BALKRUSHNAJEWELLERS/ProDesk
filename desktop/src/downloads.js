import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { app, dialog, session, shell } from "electron";
import { canSave } from "./rules.js";

/** "Save as" for every download, progress on the taskbar, and a notification that opens the folder. */
export function handleDownloads({ getWindow, notify }) {
  const active = new Set();
  const progress = () => {
    const win = getWindow();
    if (!win) return;
    const total = [...active].reduce((n, i) => n + i.getTotalBytes(), 0);
    const done = [...active].reduce((n, i) => n + i.getReceivedBytes(), 0);
    win.setProgressBar(!active.size ? -1 : total ? done / total : 2);
  };
  session.defaultSession.on("will-download", (event, item) => {
    const name = basename(item.getFilename());
    if (!canSave(name)) {
      event.preventDefault();
      dialog.showMessageBox(getWindow(), {
        type: "warning",
        message: "This file was not saved.",
        detail: "The link has expired or the file type is not allowed. Try the download again.",
      });
      return;
    }
    // Without a title, Windows would show the private link
    item.setSaveDialogOptions({ title: "Save as", defaultPath: join(app.getPath("downloads"), name) });
    active.add(item);
    item.on("updated", progress);
    item.once("done", async (_e, state) => {
      active.delete(item);
      progress();
      if (state === "cancelled") return;
      if (state !== "completed") return notify("Download failed", `${name} could not be saved. Try again.`);
      const path = item.getSavePath();
      // Tell Windows the file came from the internet, as browsers do, so Office opens it in Protected View
      await writeFile(`${path}:Zone.Identifier`, "[ZoneTransfer]\r\nZoneId=3\r\n").catch(() => {});
      notify("Download finished", basename(path), () => shell.showItemInFolder(path));
    });
  });
}
