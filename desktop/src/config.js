import { readFileSync } from "node:fs";
import { app } from "electron";
import { parseAppUrl } from "./rules.js";

// The server address is fixed when the installer is built (scripts/build.mjs). An installed app ignores
// environment variables, so nobody can point it at a look-alike site. It is an address, not a secret:
// the package contains no keys or passwords.
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

export const APP_ID = "app.prodesk.desktop"; // never change after the first release: updates depend on it
export const NAME = manifest.productName ?? "ProDesk";
export const ORIGIN = parseAppUrl(
  app.isPackaged ? manifest.appUrl : (process.env.PRODESK_APP_URL ?? "http://localhost:3000"),
);
export const HOME = `${ORIGIN}/pro`;
