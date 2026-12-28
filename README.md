# ProDesk (working name)

Consulting marketplace + professional office-management platform. One Next.js app serves the website, the PWA and the Windows desktop app ([desktop/](desktop/README.md)).

Planning documents: [docs/](docs/).

| Document                                                                                   |                                                                   |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| [Deployment](docs/11-deployment.md)                                                        | Going online, monitoring, backups, updates, emergencies           |
| [Installation](docs/12-installation.md)                                                    | Web app, Windows program, building the installer, developer setup |
| [API](docs/10-api.md)                                                                      | Endpoints, errors, roles, data model                              |
| [Security report](docs/13-security-report.md), [testing report](docs/14-testing-report.md) | What was checked, found, fixed and is still missing               |
| [Structure](docs/09-project-structure.md), [decisions](docs/06-decisions.md)               | How it is built and why                                           |

## Setup

```powershell
npm install
copy .env.example .env   # fill in values
npm run db:dev           # local database; paste printed URL into .env
npm run db:deploy        # apply migrations (embedded dev DB: use migrate diff + deploy, not migrate dev)
$env:ADMIN_EMAIL="you@x.com"; $env:ADMIN_NAME="You"; npm run admin:create   # the only way to create an admin
npm run db:catalogue     # the starting categories and services
npm run db:seed          # optional: fictional demo professionals for the public site
npm run dev
```

Details, environments and structure: [docs/09-project-structure.md](docs/09-project-structure.md).

## Scripts

`dev`, `build`, `lint`, `format`, `test`, `test:e2e`, `test:perf`, `launch:check`, `db:catalogue`, `admin:create`, `db:dev`, `db:migrate`, `db:deploy`, `db:seed`, `db:generate`.

## Layout

- `src/config` brand and constants (rename the product in `site.js`)
- `src/server` server-only code: env validation, DB, auth, policy, storage, background jobs, business logic
- `src/components/ui` design-system primitives; `src/components/layout` shells
- `/design-system` living style reference (development only)
