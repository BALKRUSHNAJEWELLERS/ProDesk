import { app, session, shell } from "electron";
import { allowPermission, canFrame, canOpenOutside, isAppUrl } from "./rules.js";

/** Applies to every page the app ever creates, whatever creates it. Call before the app is ready. */
export function lockDown(origin) {
  const openOutside = (url) => canOpenOutside(url) && shell.openExternal(url).catch(() => {});

  app.on("web-contents-created", (_e, contents) => {
    contents.on("will-frame-navigate", (e) => {
      if (e.isMainFrame ? isAppUrl(e.url, origin) : canFrame(e.url, origin)) return;
      e.preventDefault();
      if (e.isMainFrame) openOutside(e.url);
    });
    contents.on("will-redirect", (e) => {
      if (!(e.isMainFrame ? isAppUrl(e.url, origin) : canFrame(e.url, origin))) e.preventDefault();
    });
    // No second windows: outside links open in the normal browser, our own pages in the main window
    contents.setWindowOpenHandler(({ url }) => {
      if (isAppUrl(url, origin)) contents.loadURL(url);
      else openOutside(url);
      return { action: "deny" };
    });
    contents.on("will-attach-webview", (e) => e.preventDefault());
  });

  app.whenReady().then(() => {
    const s = session.defaultSession;
    s.setPermissionRequestHandler((_c, permission, done, details) =>
      done(allowPermission(permission, details.requestingUrl, origin)),
    );
    s.setPermissionCheckHandler((_c, permission, requestingOrigin) =>
      allowPermission(permission, requestingOrigin, origin),
    );
    s.setDevicePermissionHandler(() => false);
  });
}

/** The page may call only these functions, and only from the main frame of our own site. */
export function allowIpc(ipcMain, origin, handlers) {
  for (const [channel, fn] of Object.entries(handlers))
    ipcMain.handle(channel, (event, ...args) => {
      const frame = event.senderFrame;
      if (!frame || frame.parent || !isAppUrl(frame.url, origin)) throw new Error("Not allowed");
      return fn(event.sender, ...args);
    });
}
