# Project Structure and Environments

## Decision: modular single package, desktop as a separate package
A monorepo (npm workspaces) would add tooling cost without a sharing benefit: the Electron app loads the deployed web app and shares **no source code** with it. So:

- **Root = the web platform** (website + PWA + API), one Next.js package.
- **`desktop/` = independent Electron package**, its own dependencies. Not part of the web build; the root lint and format commands do cover it.
- Revisit workspaces only if a shared package (e.g. a public API SDK) appears.

## Layers and where they live

| Concern | Location | Rule |
|---|---|---|
| Frontend (pages, routes) | `src/app/**` | Route groups: `(public)`, `(auth)`, plus `client/`, `pro/`, `admin/` areas |
| Shared components | `src/components/ui`, `src/components/layout` | May not import server code (ESLint-enforced) |
| Brand/config | `src/config` | `site.js` (name), `nav.js` |
| Sample data (prototypes) | `src/data` | Only for `/design-system` and `/desktop-preview`, which answer 404 in production |
| Backend foundation | `src/server/*.js` | `server-only`; see `src/server/README.md` |
| Authentication | `src/server/auth/` | Passwords, sessions, one-time links |
| Storage | `src/server/storage/` | Drivers `local` (development) and `s3`; `scan.js` is the virus scanner |
| Business modules | `src/server/modules/<domain>/` | Thin routes call modules |
| Background jobs | `src/server/jobs/` | Reminders and email/push delivery; started by `src/instrumentation.js` |
| Platform settings | `src/config/platform-settings.js`, `src/server/modules/settings.js` | Values an administrator can change while the platform runs; never secrets |
| Plans and limits | `src/lib/billing.js` (rules), `src/server/modules/plan-limits.js`, `subscriptions.js` | Whatever adds a member, client or document calls `assertRoom()` in the same transaction |
| Payment provider | `src/server/billing.js` | Empty on purpose; the only place that may talk to a provider |
| API endpoints | `src/app/api/**/route.js` | Always wrapped in `route()` |
| Database | `prisma/schema.prisma`, `prisma/migrations` | Generated client in `src/generated` (git-ignored, regenerated on `npm install`) |
| PWA | `src/app/manifest.js`, `src/app/sw.js/route.js` + `public/sw-core.js` (service worker), `src/pwa/` (encrypted storage, queue, install), `src/components/pwa/`, `src/app/offline/` | `/open` is where the installed app starts. `src/pwa` must not import server code |
| Page security policy | `src/lib/csp.js`, set by `src/proxy.js` | A new outside address (images, uploads, frames) must be added there |
| Desktop | `desktop/` | See `desktop/README.md`. The web app reaches it only through `src/lib/desktop.js` |
| Tests | `tests/` | Unit by default; DB integration gated by `RUN_DB_TESTS=1` |
| Docs | `docs/` | Planning, decisions, brand, structure |

## Environments

| | Development | Production |
|---|---|---|
| Database | `npm run db:dev` (Prisma's embedded Postgres, throwaway) | Managed PostgreSQL, India region, PITR backups |
| Config source | `.env` (git-ignored) | `deploy/.env` on the server or the host's secret manager; never in the repo or the client bundle |
| Migrations | `npm run db:migrate` (creates + applies) | `npm run db:deploy` in the release pipeline (applies committed migrations only) |
| Logs | JSON, level `debug` | JSON, level `info`, shipped to a log platform |
| Validation | `env()` fails fast naming bad variables (never values); refuses the dev-placeholder session secret when `NODE_ENV=production` |

Only variables prefixed `NEXT_PUBLIC_` reach the browser; none are used for secrets.

## Common commands (PowerShell)
```powershell
npm install            # also generates the Prisma client
npm run db:dev         # start local database (detached); copy its URL into .env
npm run db:migrate     # apply schema changes in development
npm run dev            # http://localhost:3000, health at /api/health
npm run lint; npm test; npm run build
$env:RUN_DB_TESTS=1; npm test   # include database integration tests
npm run format         # Prettier
```

## Database foundation (migration `init`)
`users`, `sessions` (token hash only), `workspaces` (tenant boundary), `memberships`, `audit_logs`, `rate_limit_buckets`, with enums for roles and statuses. Business tables arrive with their modules. **Row-level security** is added with the first tenant-owned business table (clients), since it has nothing to protect before then.

## Error and logging contract
Every API route is wrapped by `route()`: request id (`x-request-id`), one structured log line per request, secrets redacted, and uniform errors `{ "error": { "code", "message", "details?", "requestId" } }`. Unknown errors return a generic 500; full detail goes only to the logs.

## Deployment, checks and measurements
| What | Where |
|---|---|
| Server images and one-server setup | `Dockerfile`, `deploy/` (see [11-deployment.md](11-deployment.md)) |
| Encrypted backups, launch check | `scripts/backup.mjs`, `scripts/launch-check.mjs` (`npm run launch:check`) |
| Starting categories and services | `prisma/catalogue.mjs` (`npm run db:catalogue`); fills an empty catalogue only |
| The whole story in real browsers | `tests/e2e/` (`npm run test:e2e`): needs `npm run build`, Edge, `desktop/` installed and an empty PostgreSQL in `E2E_DATABASE_URL` |
| Speed with a lot of data | `tests/perf/` (`npm run test:perf`), same needs, plus `psql` on the PATH |

## Known limits
- The local development database is embedded and has a single connection. Run the database tests on a real PostgreSQL.
- Rate limiting is stored in PostgreSQL (one query per check). Move it to Redis if it becomes a burden.
