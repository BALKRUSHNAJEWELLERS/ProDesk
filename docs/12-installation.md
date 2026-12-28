# Installation

## Website

Nothing to install. Any current version of Chrome, Edge, Firefox or Safari.

## App on a phone or computer (PWA)

| Device | How |
|---|---|
| Android (Chrome, Edge, Samsung Internet) | Open the site, sign in, choose **Install** on the overview page. Or browser menu → *Install app* |
| iPhone, iPad (Safari) | Share button → *Add to Home Screen*. Push messages need iOS 16.4 or later and work only in the installed app |
| Windows, Mac (Chrome, Edge) | The install symbol in the address bar |

In the installed app, lists can also be read without a connection, and new tasks, notes and uploads are sent later. Settings → *App on this device* switches this off. Logging out removes everything from the device.

## Windows program

For Windows 10 and 11, 64 bit.

1. Download `ProDesk-Setup-<version>.exe` from the downloads address and open it. It needs no administrator password.
2. Sign in with the same account as on the website.

It updates itself and asks before restarting. Remove it under Settings → Apps. Closing the window keeps it in the tray, next to the clock; right-click there to quit.

If Windows shows "Windows protected your PC", the installer has no code-signing certificate yet. Only the publisher can solve that. Do not teach people to click it away.

## Building the installer (publisher)

On a Windows computer with Node.js 22:

```powershell
cd desktop
```

```powershell
npm ci
```

```powershell
$env:APP_URL = "https://app.example.com"; $env:UPDATE_URL = "https://downloads.app.example.com/desktop"; $env:CSC_LINK = "C:\path\to\certificate.pfx"; $env:CSC_KEY_PASSWORD = "..."; npm run dist
```

Three files in `desktop/dist` belong on the server: the `.exe`, its `.blockmap` and `latest.yml`. The address is fixed inside the installer: a new address needs a new installer. More in [desktop/README.md](../desktop/README.md).

## On a developer's computer

Node.js 22 or later.

```powershell
npm install
```

```powershell
copy .env.example .env
```

```powershell
npm run db:dev
```

Put the address it prints into `.env` as `DATABASE_URL`, and a random text of at least 32 characters as `SESSION_SECRET`. Then:

```powershell
npm run db:deploy
```

```powershell
npm run db:catalogue
```

```powershell
$env:ADMIN_EMAIL = "you@example.com"; $env:ADMIN_NAME = "You"; npm run admin:create
```

```powershell
npm run dev
```

Without `SMTP_URL`, emails are not sent: read them at http://localhost:3000/dev/outbox. Files are kept in a local folder. `npm run db:seed` adds invented professionals for trying things out; never use it on a live system.
