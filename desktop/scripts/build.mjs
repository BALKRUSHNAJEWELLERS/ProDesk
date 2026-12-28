/**
 * Builds the Windows installer into dist/.
 *
 *   APP_URL      address of the web app, for example https://app.example.com
 *   UPDATE_URL   folder where dist/ is published, for example https://downloads.example.com/desktop
 *   Signing      CSC_LINK + CSC_KEY_PASSWORD (certificate file), or AZURE_SIGN_ENDPOINT, AZURE_SIGN_ACCOUNT,
 *                AZURE_SIGN_PROFILE and AZURE_SIGN_PUBLISHER with the usual AZURE_* login variables
 *
 *   --unsigned       for testing only: without it, a build that cannot be signed fails
 *   --version=1.2.3  use this version instead of the one in package.json
 *   --out=folder     default: dist
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { build, Platform, Arch } from "electron-builder";
import { parseAppUrl } from "../src/rules.js";

const { values: args } = parseArgs({
  options: {
    unsigned: { type: "boolean", default: false },
    version: { type: "string" },
    out: { type: "string", default: "dist" },
  },
});
const env = process.env;
const stop = (message) => {
  console.error(`\n${message}\n`);
  process.exit(1);
};

function address(name, parse) {
  try {
    return parse(env[name]);
  } catch {
    return stop(`${name} is missing or not a valid HTTPS address. See desktop/README.md.`);
  }
}
const appUrl = address("APP_URL", parseAppUrl);
const updateUrl = address("UPDATE_URL", (value) => {
  const url = new URL(value);
  parseAppUrl(url.origin); // HTTPS, or this computer for testing
  if (url.search || url.hash || url.username) throw new Error();
  return url.href.replace(/\/$/, "");
});

const azure = env.AZURE_SIGN_ENDPOINT && {
  endpoint: env.AZURE_SIGN_ENDPOINT,
  codeSigningAccountName: env.AZURE_SIGN_ACCOUNT,
  certificateProfileName: env.AZURE_SIGN_PROFILE,
  publisherName: env.AZURE_SIGN_PUBLISHER,
};
if (azure && Object.values(azure).some((v) => !v)) stop("Set all four AZURE_SIGN_ variables.");
if (!args.unsigned && !azure && !env.CSC_LINK && !env.WIN_CSC_LINK)
  stop("No signing certificate. Set CSC_LINK, or add --unsigned for a test build that you do not hand out.");

const { version: ownVersion } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const version = args.version ?? ownVersion;

await build({
  targets: Platform.WINDOWS.createTarget("nsis", Arch.x64),
  publish: "never", // uploading is a separate, deliberate step
  config: {
    appId: "app.prodesk.desktop", // same as APP_ID in src/config.js
    copyright: `Copyright © ${new Date().getFullYear()} ProDesk`,
    directories: { output: args.out, buildResources: "build" },
    files: ["src/**", "package.json"],
    extraMetadata: { appUrl, version },
    asar: true,
    npmRebuild: false, // no native modules
    electronLanguages: ["en-US"],
    forceCodeSigning: !args.unsigned,
    electronFuses: {
      runAsNode: false,
      enableCookieEncryption: true,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
      grantFileProtocolExtraPrivileges: false,
    },
    win: {
      icon: "build/icon.png",
      requestedExecutionLevel: "asInvoker",
      artifactName: "${productName}-Setup-${version}.${ext}",
      ...(azure ? { azureSignOptions: azure } : {}),
    },
    nsis: {
      oneClick: false,
      perMachine: false, // for the current user: no administrator password, also not for updates
      allowElevation: false,
      packElevateHelper: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: "ProDesk",
      uninstallDisplayName: "ProDesk",
      include: "build/installer.nsh",
    },
    publish: { provider: "generic", url: updateUrl },
  },
});
console.log(
  `\nProDesk ${version} for ${appUrl}, ${args.unsigned ? "NOT SIGNED: for testing only" : "signed"}\n`,
);
