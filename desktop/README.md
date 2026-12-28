# ProDesk for Windows (Electron)

An independent package with its own `package.json` and `node_modules`. It is a hardened window around the web app:
every screen, login and piece of data comes from the shared server, so nothing is built twice and the app holds no
secrets. It adds what a browser tab cannot: menus and shortcuts, a tray icon, Windows notifications, Save as, a
remembered window and automatic updates.

## Develop

```powershell
npm install
npm start    # needs the web app on http://localhost:3000; set PRODESK_APP_URL for another address
npm test     # rules, update flow, and the real app against a test server that misbehaves (about 40 seconds)
```

If `npm start` says Electron is not installed, run `node node_modules/electron/install.js` once.

| File                                                | Purpose                                                                                 |
| --------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `src/main.js`                                       | Start, tray, closing to the tray, connects the parts                                    |
| `src/window.js`, `src/offline.*`                    | The window, its remembered size, the "no connection" page                               |
| `src/security.js`, `src/rules.js`                   | What a page may do: addresses, windows, permissions, download types                     |
| `src/preload.cjs`                                   | The bridge: `window.desktop` with `version`, `download(url)` and `show()`, nothing else |
| `src/downloads.js`, `src/menu.js`, `src/updates.js` | Save as, menus, automatic updates                                                       |
| `scripts/build.mjs`, `build/`                       | Installer                                                                               |

## Build the installer

```powershell
$env:APP_URL = "https://app.example.com"
$env:UPDATE_URL = "https://downloads.example.com/desktop"
$env:CSC_LINK = "C:\path\to\certificate.pfx"
$env:CSC_KEY_PASSWORD = "..."
npm run dist
```

The result is `dist/ProDesk-Setup-<version>.exe` (Windows x64). It installs for the current user without an
administrator password, and adds a desktop shortcut, a Start menu shortcut and an uninstaller.

- **`APP_URL`** is fixed inside the installer. An installed app ignores environment variables, so nobody can point it at
  a look-alike site. A different address needs a new installer.
- **Signing.** Without a certificate the build stops. `npm run dist -- --unsigned` makes a test build: Windows shows a
  SmartScreen warning for it, and updates are then protected by HTTPS and the file hash only. New certificates are
  usually kept on a hardware key or in the cloud. For Azure signing, set `AZURE_SIGN_ENDPOINT`, `AZURE_SIGN_ACCOUNT`,
  `AZURE_SIGN_PROFILE` and `AZURE_SIGN_PUBLISHER` instead of `CSC_LINK`.
- Keep the certificate and its password out of this repository. Use the secret store of the build machine.

## Release an update

1. Raise `version` in `package.json`, run `npm test`, then `npm run dist`.
2. Install the result once on a test computer and sign in.
3. Upload to `UPDATE_URL`, in this order: `ProDesk-Setup-<version>.exe`, its `.blockmap`, and **`latest.yml` last**.
   Installed apps look at `latest.yml`, so the files it names must already be there. Do not let it be cached.
4. Keep the previous installer online: it makes the next download smaller.

Update hosting is plain file hosting over HTTPS. Only the people who release may write to it. A faulty release cannot be
withdrawn from computers that already have it: publish a higher version with the fix (the app never goes back).

The app looks for updates 15 seconds after it starts and every 4 hours, downloads in the background, and asks before it
restarts. "Later" installs it when the app is closed. Problems are written to `%APPDATA%\ProDesk\logs\updates.log`.

**Before the first public release**, confirm the name "ProDesk" and the app id `app.prodesk.desktop` (`src/config.js`,
`scripts/build.mjs`, `build/installer.nsh`). Changing them later breaks updates of installed copies.
