# Security report

2026-12-26. A self-assessment by the developer of the system, with automated tests and a manual review. **It does not replace a penetration test by somebody independent**, which is recommended before many real tax documents are stored here.

## Result

No open critical finding. Before the public launch, three things need a decision from you: [two-step sign-in](#what-is-still-missing), the legal texts, and an independent test.

## Problems found in this phase, all fixed

| # | Severity | Problem | Fix | Kept fixed by |
|---|---|---|---|---|
| 1 | High (launch) | Upload links contained the checksum of an empty file. A real S3 bucket would have refused **every** upload | Checksums only where required | `tests/storage.test.js`, strict stand-in storage in the journey |
| 2 | High | Files were checked for type and size, not for viruses | ClamAV scans the sealed copy before a file becomes available. No answer from the scanner means no upload | `security.test.js`, journey (test virus) |
| 3 | Medium | The sign-in page could be made to forward to another site: `/login?next=/%09/evil.example` | Control characters are refused | `dashboards.test.js` |
| 4 | Medium | Visitors could make up their address in `X-Forwarded-For` and get around rate limits | Only the entry written by our own proxy counts | `security.test.js` |
| 5 | Medium | A NUL character in an address or field caused server error 500 on about 60 endpoints | Refused or removed in one central place | `security.test.js` sends nonsense to every endpoint |
| 6 | Medium | JSON bodies had no size limit | 1 MB, answer 413 | `src/server/api.js` |
| 7 | Low | Design and development pages were reachable in production | They answer 404 | `launch-check.mjs` |
| 8 | Low | Expired sessions, used links and abandoned uploads were kept for ever | Hourly clean-up | `security.test.js` |
| 9 | Low | Two libraries used by the build tools had four known "high" problems | Newer versions; `npm audit` reports 0 | CI stops at "high" |
| 10 | Low | A slow or absent database could block requests without end | Limits of 10 s to connect and 30 s per query | `src/server/db.js` |

## What was checked

| Area | How it works | Tested by |
|---|---|---|
| **Sign-in** | Argon2id; 12 characters or more; 5 wrong attempts lock the account for 15 minutes; the same answer whether an address exists or not | `auth.test.js`, journey |
| **Sessions** | Random token, only its hash is stored; `HttpOnly`, `SameSite=Lax`, `Secure`; ends after 8 hours without use or 30 days; ends everywhere on password change and suspension | `auth.test.js`, journey (password reset signs out the other device) |
| **Roles** | Checked on the server for every request. Administrators exist only through a command on the server | Every administration endpoint is called as client and as professional |
| **Separate practices** | Every query of a practice goes through `tenantDb`, which adds the practice's id. Ids in requests are checked for ownership | Two practices and two clients try each other's records at every endpoint that takes an id; every list is searched for foreign records |
| **Every endpoint** | The test finds all endpoints by itself. A new one that answers without sign-in makes it fail until it is put on the list of public ones | `security.test.js` |
| **Documents** | Private bucket; links valid for 60 seconds for reading and 5 minutes for sending; the content must match the type; the checked copy has a name the sender never knew, so it cannot be swapped; each download is logged | `documents.test.js`, `storage.test.js`, journey |
| **Input** | Every body and parameter goes through a schema. No HTML from users is ever shown as HTML. SQL only with parameters | Nonsense to every endpoint, never a 500 |
| **Rate limits** | Stored in the database, so they hold across several servers | `auth.test.js`, `security.test.js` |
| **Other websites** | Changes need the right `Origin`; pages cannot be framed; the content policy allows scripts only from our server and connections only to it and to the storage | `security.test.js`, `csp.test.js` |
| **Windows app** | Sandbox and context isolation on, Node off; it shows only our address; pages get three harmless functions (`version`, `download`, `show`); camera and location refused; never goes back to an older version | `desktop/test`, journey |
| **Installed web app** | Documents, messages and tax numbers are never kept on the device. Lists are encrypted and removed on logout | `pwa` tests, journey |
| **Secrets** | Only on the server. PAN is masked everywhere; showing it is logged. Logs hide passwords, tokens and tax numbers | Search through the browser files and the installer, see below |
| **Backups** | AES-256-GCM, a key of their own, no sign-ins inside | Journey: wrong key, damaged file, full restore |
| **Record of events** | Sign-ins, refusals, downloads, administration, viruses. Administrators see numbers and events, not the work of practices | Journey |

**Search for secrets.** The files sent to browsers (all of `.next/static` and `public`) and the 320 files inside the Windows program were searched for the real values in `.env`, for names of secret settings, and for the patterns of keys and database addresses: nothing found. `.env` and `deploy/.env` are ignored by Git and kept out of the Docker image.

## What is still missing

In order of importance.

1. **No two-step sign-in.** Whoever learns a password is in. Most important for administrators and professionals, who can see many clients' papers. Recommended before the public launch. Until then: a long password from a password manager for every administrator, and as few administrators as possible.
2. **One layer between practices.** Separation is enforced and tested in the application, not a second time by the database (row-level security). One careless future query could break it; the tests above are there to notice.
3. **Known passwords are not refused.** Somebody may choose a password that has already leaked elsewhere.
4. **No self-service for data rights.** Export and deletion of a person's data (DPDP Act) have to be done by hand.
5. **Inline scripts are allowed** by the content policy, because pages built in advance need them. There is no known way to get a script into a page; the policy would just not be a second barrier.
6. **One kind of administrator**, with all rights.
7. **Old Word and Excel files** can contain macros. The scanner finds known malware, not every new one.
8. **The database user of the single-server setup** is its superuser. It can only be reached from the app and has no open port.

## For operation

- Turn on two-step sign-in at the hosting, domain, storage and email providers. Those accounts are worth more than any password in this system.
- Give each person their own administrator account.
- Update every month: `npm audit`, new images (`docker compose build --pull`), database and scanner.
- Replace secrets once a year and whenever somebody with access leaves.
