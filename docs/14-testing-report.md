# Testing report

2026-12-26, on the development computer (Windows 11, 8 GB memory). All numbers are measured, none are estimates.

## Result

All critical workflows passed on the production build, with a real PostgreSQL 18, real browsers and the real Windows program. **Not tested, because the accounts or tools do not exist here:** see [the list below](#not-tested). The platform is therefore ready to be deployed, not yet proven in operation.

| Suite | Result | Command |
|---|---|---|
| Automated tests (server, database, rules) | 273 passed, 0 failed | `npm test` with `RUN_DB_TESTS=1` |
| The journey, in real browsers | 27 of 27 steps passed; no error in the pages, and one in the server log: while starting on the busy test computer, its first try to reach the database took more than 10 seconds. It recovered by itself | `npm run test:e2e` |
| Windows program | All passed | `npm test` in `desktop/` |
| Known problems in libraries | 0 | `npm audit` |

## The journey

One continuous story. Everything is done through the screens, as a person would. Storage, mail server and virus scanner are stand-ins on the same computer; the rest is the real system, including the self-contained server that the Docker image runs.

1. The administrator is created on the server.
2. A professional registers, confirms the address from the email and is **not** yet in the directory.
3. The professional sends a certificate; the administrator approves it.
4. Profile and opening hours are published.
5. A client registers, finds the professional, picks a time and asks for a consultation.
6. The professional accepts; client record and appointment appear.
7. The professional asks for a document. The client first sends an infected file (refused), then a clean one.
8. The professional downloads it, compares it, approves it.
9. A task is created and shown to the client. Both write to each other; the answer appears without reloading.
10. The result is shared, the task finished; the client sees both. **Service completed.**
11. The administrator sees numbers and events, but neither the documents nor the tasks.
12. Every page that can be reached by links is opened in all roles (over 80 kinds of pages), without an error.
13. Forgotten password: the new one works, the other device is signed out.

### One account on three platforms

The same professional is signed in on the website, in the installed web app (as an Android phone) and in the Windows program at the same time.

- All three show the client, the documents and the task made on the website.
- A task made on each appears on the other two. A changed status appears everywhere.
- The phone loses its connection, a task is written, the connection returns: the task is on the other two.
- Logging out on the phone empties its storage; the others stay signed in.

### The bad day

- The backup is encrypted. A wrong key and a damaged file are refused before the database is touched.
- The backup is restored into an empty database, all counts are compared, and the platform runs on it.
- The launch check finds exactly what is missing on a test computer (HTTPS and the legal texts).

## Speed

Database with 300 practices, 25,000 clients, 80,000 tasks, 60,000 documents, 100,000 messages and 300,000 audit entries. The practice measured is far larger than usual: 2,000 clients, 20,000 tasks, 20,000 documents. Server, database and test ran on the same small computer.

Slowest of 6 to 12 calls, in milliseconds:

| | Before | After | What changed |
|---|--:|--:|---|
| Tasks page | 1,853 (8 MB) | 328 (0.6 MB) | Edit forms are built when opened |
| Documents, folders | 1,700 (3.6 MB) | 399 (0.4 MB) | 60 folders per page, search by name |
| All documents | 1,229 | 485 | Lighter list of clients |
| Messages | 1,096 | 261 | Reads the last message only, not all |
| Appointments | 853 | 388 | Lighter list of clients |
| Audit log | 537 | 186 | Index by time |

After the changes, 64 of 66 addresses stay below the goals (300 ms for the API, 800 ms for pages). The two others: a page of tasks after the first thousand (500 ms), and the copy for offline use of the very large practice (301 ms).

**Many at once**: 25 people clicking without pause: 28 answers per second, half within 0.8 s, 95 % within 1.8 s, no errors. That is one server process on this computer; people who read in between are many more. [How to grow](11-deployment.md#growing).

**Large file**: the server needs 0.1 s to hand out the upload link for 25 MB and 3.2 s to copy, check and scan the file (with the stand-in scanner). In between, the time depends on the visitor's connection: the file goes straight to the storage, not through our server.

### On a middling phone

Slow 4G and a processor slowed down four times, nothing cached. The goal for the main content is 4 seconds.

| Page | Main content visible | Loaded | Jumps while loading |
|---|--:|--:|--:|
| Home | 2.8 s (before: 3.7 s) | 378 kB | none |
| Find a professional | 1.5 s (before: 2.6 s) | 365 kB | none |
| A profile | 1.5 s (before: 3.1 s) | 361 kB | none |
| Services | 1.3 s (before: 3.3 s) | 278 kB | none |
| Sign in | 1.3 s (before: 4.4 s) | 263 kB | none |
| Overview, signed in | 1.6 s | 288 kB | none |
| Clients | 1.9 s | 303 kB | none |
| Tasks | 1.7 s | 294 kB | none |
| Documents | 1.4 s | 289 kB | none |
| Tasks, practice with 2,000 clients | 2.6 s (before: 9.7 s) | 399 kB | none |

Two of the public pages jumped while loading (score 0.7 to 0.8, good is below 0.1); fixed. The menu of the signed-in pages used to load a library of 1,500 icons (920 kB). It now loads the 25 it needs, and a rule in the code check keeps it that way.

## Not tested

| What | Why | When |
|---|---|---|
| Docker images and `compose.yml`, `Caddyfile` | No Docker on this computer. The server inside the image was tested without it | CI job `images`, then the first deployment |
| Real S3 or R2, real mail server, real ClamAV | They need your accounts | `npm run launch:check` asks all three |
| Real phones, Safari on iPhone | None here; Edge played the phone | Before opening, with the list in [12-installation.md](12-installation.md) |
| Signed installer, installation on a fresh Windows | No certificate | With the first signed build |
| Push messages to a real device | They need HTTPS and a public address | After deployment |
| Weeks of operation, attacks by professionals | | Trial phase and independent test |
