# Deployment

How to put the platform online and keep it running. Everything the server needs is in this repository. What it cannot contain are your accounts, your domain and your secrets.

**State on 2026-12-26: nothing is online yet.** The parts were tested as described in [14-testing-report.md](14-testing-report.md). The Docker files could not be run on the development computer (no Docker there); CI builds and starts them (`.github/workflows/ci.yml`, job `images`). Look at that job before the first deployment.

## What you need first

| What | Notes |
|---|---|
| A server | Linux with Docker, 4 GB memory or more (the virus scanner alone takes about 1.5 GB), 2 processors, 40 GB disk, in an Indian region |
| A domain | Two names pointing to the server: `app.example.com` and `downloads.app.example.com` |
| Document storage | A private S3-compatible bucket (AWS S3 Mumbai, or Cloudflare R2). A second bucket for backups, best in another account or at another provider |
| An email service | SMTP access and a sender address on your domain |
| A code-signing certificate | For the Windows installer. Without it Windows warns every person who installs it |
| Legal texts | Privacy policy and terms are placeholders until you supply them |

## Parts

```
visitor ──https──> proxy (Caddy) ──> app (website, PWA, API, background jobs) ──> db (PostgreSQL 18)
   │                    └── downloads.… (installer and updates)      ├──> clamav (virus scanner)
   └──signed links, 1 to 5 minutes──> document bucket <──────────────┘
                                      backup ── every night, encrypted ──> backup bucket
```

Only the proxy can be reached from outside. The database and the scanner have no open port.

## 1. Storage

**Document bucket**: block all public access, switch on default encryption and versioning. Keep old versions for 30 days with a lifecycle rule. Give the server a key that may only use this bucket: `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` on its files, plus `s3:ListBucket` and `s3:GetBucketVersioning` on the bucket (for the launch check).

CORS rule, with your address:

```json
[{ "AllowedOrigins": ["https://app.example.com"], "AllowedMethods": ["PUT", "GET"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 3600 }]
```

**Backup bucket**: private, versioning on, its own key. If the provider offers object lock, use it: then not even a stolen key can remove backups.

## 2. Settings

On the server:

```bash
git clone <your repository> prodesk && cd prodesk
cp deploy/.env.example deploy/.env && chmod 600 deploy/.env
```

Fill in `deploy/.env`; every line is explained there. Two things matter most:

- **`BACKUP_KEY`**: keep a copy outside the server, for example in a password manager. Without it no backup can be opened, by anybody.
- **`VAPID_*`**: never change them later, or every device has to switch on push messages again.

## 3. Start

```bash
docker compose -f deploy/compose.yml --env-file deploy/.env up -d --build
```

The `release` part updates the database and adds the starting list of services, then the app starts. HTTPS certificates are fetched automatically once both names point to the server and ports 80 and 443 are open. The first start of the virus scanner takes a few minutes; until then uploads are refused with "try again".

Create the administrator. There is no other way to get one:

```bash
docker compose -f deploy/compose.yml --env-file deploy/.env run --rm \
  -e ADMIN_EMAIL=you@example.com -e ADMIN_NAME="Your Name" release node prisma/create-admin.mjs
```

Then sign in, open Administration → Settings and enter the contact email.

## 4. Check before opening

```bash
docker compose -f deploy/compose.yml --env-file deploy/.env run --rm release node scripts/launch-check.mjs --mail you@example.com
```

It asks the real services: does an upload link work, is the bucket really private, does the scanner recognise the test virus, is there a fresh backup, are the legal pages still placeholders. **Do not open the site while it reports a failure.**

Afterwards go through one booking by hand with two email addresses of your own, on a computer and on a phone.

## 5. Windows installer

Build it on Windows with the final address (see [12-installation.md](12-installation.md)). Copy the three files to `deploy/downloads/desktop/` on the server, `latest.yml` last. They are then at `https://downloads.app.example.com/desktop/`.

## Monitoring

| What | How |
|---|---|
| Is it up? | Let an uptime service ask `https://app.example.com/api/health` every minute. It answers 503 when the database is away **or** reminders and emails have stopped |
| Server errors | `ALERT_WEBHOOK_URL` gets a message at most every 5 minutes, without personal data. Details are in the log |
| Backups | `BACKUP_PING_URL` is called after each good backup. A service such as healthchecks.io tells you when it stays silent. A failed backup also goes to `ALERT_WEBHOOK_URL` |
| Logs | `docker compose … logs -f app`: one JSON line per request with an id. People see the same id in error messages |
| Slow queries | The database logs everything above half a second |
| Security events | Administration → Audit log. Look for `file.malware` and outcome `deny` |

## Backups and restoring

The `backup` part makes an encrypted copy of the database every night and keeps 35 days, always at least three. Sign-ins and one-time links are left out on purpose: they must not come back to life. Files are not in it; versioning of the bucket protects them.

**At most one day of work can be lost** this way. If that is too much, use a managed PostgreSQL with point-in-time recovery: set its address as `DATABASE_URL`, remove `db` from `compose.yml`, and keep the nightly copy as a second line.

Restore into a new, empty database, look at it, then switch over:

```bash
C="docker compose -f deploy/compose.yml --env-file deploy/.env"
$C exec db createdb -U prodesk prodesk_restored
$C run --rm backup node scripts/backup.mjs list
$C run --rm backup sh -c 'node scripts/backup.mjs restore latest "${DATABASE_URL%/prodesk*}/prodesk_restored"'
$C stop app
$C exec db psql -U prodesk postgres -c 'alter database prodesk rename to prodesk_old' -c 'alter database prodesk_restored rename to prodesk'
$C up -d app
```

A wrong key or a damaged file is noticed before the database is touched. Everybody has to sign in again. **Practise this every three months.**

## Updates

```bash
git pull
docker compose -f deploy/compose.yml --env-file deploy/.env up -d --build
```

Expect less than a minute of interruption. Make a backup first when the release changes the database (`run --rm backup node scripts/backup.mjs run`). Open pages keep working; the installed web app offers "Update now".

**Going back**: check out the previous version and start again. Database changes are not undone, so each one must also work with the version before it: add first, remove one release later.

## When something goes wrong

| Problem | Do this |
|---|---|
| Site is down | `… ps`, then `… logs --tail 200 app`. `… restart app` is safe at any time |
| Uploads answer "try again" | `… logs clamav`. Usually too little memory |
| No emails arrive | Administration → Notifications shows failed deliveries. Check the mail service, SPF and DKIM |
| Someone's account is taken over | Administration → Users → suspend. That ends all sign-ins at once. Then the audit log |
| `SESSION_SECRET` or a storage key leaked | Replace it in `deploy/.env`, `up -d`, and withdraw the old key at the provider |
| Personal data may have leaked | Write down when and what, keep the logs, call your lawyer: Indian law (DPDP Act, CERT-In rules) sets short deadlines for reporting |

## Growing

One server process answers about as many people as the numbers in the testing report show. First step: more processors, and `app` started several times (`up -d --scale app=3`; Caddy spreads the visitors, rate limits and reminders are shared through the database). Keep `DATABASE_POOL_MAX` × number of processes below the 100 connections PostgreSQL allows. Second step: a managed database.
