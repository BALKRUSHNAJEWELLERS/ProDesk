# Decision Log

Phase 0 open decisions, resolved on 2026-12-24 by accepting the recommendations.

| # | Decision | Outcome |
|---|---|---|
| 1 | Target country | India first (DPDP Act, ICAI/Bar Council constraints, INR pricing) |
| 2 | Language | JavaScript as the brief requires, with JSDoc + `checkJs` and Zod at every boundary. TypeScript migration remains possible |
| 3 | Hosting | Managed container host + managed PostgreSQL in an India region. Provider chosen at Phase 10; development uses local PostgreSQL |
| 4 | Brand | Working name "ProDesk" until you choose one. Kept in a single config file (`src/config/site.js`) |
| 5 | Marketplace payments in MVP | No. Deferred to post-MVP |
| 6 | Advocates in public directory | Listed in informational mode only (no promotion, no ratings) until legal opinion |

## Phase 1 toolchain facts (verified on this machine)

- Node 22.23, npm 10.9, PostgreSQL 18.6 client tools only (no server running or installed as a service), no Docker.
- Next.js 16.5.3 and React 19.3 (newer than my training data; check `node_modules/next/dist/docs` before using unfamiliar APIs).
- Prisma 7.10.1 for both CLI and client. The `prisma` 8.x CLI has no matching client yet, so it is pinned to 7.10.1.

## Phase 1 status (2026-12-24)

Done and verified: Next.js app, Tailwind theme (navy/royal/sky), UI primitives (Button, Card, Badge, Field, responsive DataTable), AppShell + public header, landing page, `/design-system`, env validation (Zod), Prisma client wiring (driver adapter), `/api/health`, security headers, Vitest, GitHub Actions CI. `npm run lint`, `npm test` and `npm run build` pass; pages render in the browser.

**Not verified: database.** No PostgreSQL server exists on this machine (only the client tools), so `/api/health` reports `degraded`. The Prisma schema is intentionally empty; identity models arrive in Phase 2. Before Phase 2, provide a database: install PostgreSQL locally, or use `npx prisma dev`, or a hosted dev database, and set `DATABASE_URL` in `.env`.

## Phase 1B: branding and UI prototypes (2026-12-24)

Built: placeholder logo/favicon/app icons, brand guidelines (docs/07), 12 public/auth pages, 7 client, 10 professional and 9 admin dashboard pages, desktop mock (`/desktop-preview`), UX/desktop plan (docs/08). All use sample data and non-functional controls, labelled as prototypes. Lint, tests and build pass; every route returns 200 (unknown profile slug 404s); desktop and 375 px mobile layouts spot-checked visually.

Known gaps: mobile bottom bar shows only 4 nav items (needs a "More" sheet, PWA phase); bottom bar is not fixed; legal pages are structure only; no `.ico` for Windows yet; no accessibility audit yet; ~15 sample pages not individually screenshotted.

## Phase 2: project initialization and cloud foundation (2026-12-24)

Added: embedded local database (`npm run db:dev`), schema + `init` migration (users, sessions, workspaces, memberships, audit_logs, rate_limit_buckets), structured logger with redaction, typed errors, `route()` API wrapper, audit and Postgres rate-limit helpers, Prettier, ESLint architecture boundary (UI cannot import server code), PWA manifest + icons, `desktop/` plan, structure/environment docs (docs/09). Verified: lint, format check, build, 9 unit + 2 DB integration tests, production server reports `/api/health` ok with the database up, and refuses the dev placeholder secret in production.

Deferred on purpose: RLS (with first tenant table), service worker (PWA phase), Electron (Phase 9), auth/storage modules (folders reserved). Not done: no commits yet; no hosted environment provisioned (needs your provider and budget decision, see decision 3).


## Phase 4: public website

- **Data**: pages call server modules directly (no self-HTTP). Read models in `src/server/modules/public.js` use `"use cache"` (revalidate 2 min) and are read behind `connection()` inside Suspense, so builds never need the database. `generateStaticParams` for profiles falls back to a placeholder when the DB is unreachable.
- **Search** is a plain GET form: no JavaScript needed, every result is a shareable URL. All filtered URLs canonicalise to `/professionals`.
- **Offset pagination** for the public directory (needs totals and sorting by fee/experience); cursor pagination stays for internal APIs.
- **Fee privacy**: advocates are informational, so fee filters/sorts exclude them entirely; service price aggregates ignore their offerings.
- **Availability** means `acceptingClients`, a profile flag set by the professional. There is no calendar-slot availability yet.
- **Photos** stay in private storage and are served by a redirect to a short-lived signed URL. No photo upload UI exists yet (API only); initials are shown otherwise.
- **Known limits**: unknown profile slugs return HTTP 200 with a not-found page and `noindex` (streaming under partial prerendering); the "Request consultation" button goes to registration; sample dev data comes from `npm run db:seed` (fictional, `@demo.invalid`).


## Phase 5: authentication and role dashboards

- **Registration** now requires a valid Indian mobile (stored as +91XXXXXXXXXX) and city. Professionals also give qualifications, experience and, for CA / Company Secretary / Advocate, a registration body and number ("where applicable"). Public admin sign-up does not exist: the API rejects the SUPER_ADMIN role, and administrators are created only with `npm run admin:create` on the server (random password printed once if none is supplied; audited).
- **Verification statuses**: Not submitted (no record), Pending, Under review (new `UNDER_REVIEW`), Verified (`APPROVED`), Rejected, plus the existing "More info requested". An admin moves Pending to Under review, then decides; a note is required to reject or ask for more. Resubmission is allowed after rejection or an info request, not while open. Only Verified professionals can be listed.
- **Route protection has two layers.** `src/proxy.js` redirects visitors with no session cookie to `/login?next=...` (a real 307). It cannot validate a session, so the real gate is `requireRole()` in `src/server/page-session.js`, called by each layout and page: it checks the session in the database, email verification, suspension and role. Wrong-role or unverified visitors are redirected, but because pages stream, that redirect arrives as a client-side redirect on an HTTP 200 and no protected content is sent. APIs keep their own server-side checks.
- **Dashboards** read the database directly from Server Components (no self-HTTP) and write through the same JSON APIs the tests cover, via small client components (`ApiForm`, `ApiButton`, `UploadButton`). Each segment has `loading.js` and `error.js`, and each list has an empty state.
- **Dev email**: there is no provider, so `/dev/outbox` (404 in production) shows verification and reset links.
- **Known limits**: no 2FA for administrators; no "log out everywhere" button or session list; no admin UI to create or manage other admins; no staff or client invitations; no client self-booking; the professional dashboard is for the account owner's own workspace only (staff of other firms see their own workspace only); sample data is gone from dashboards but `/design-system` and `/desktop-preview` still use it.


## Phase 6: professional marketplace and consultation (2026-12-25)

- **Professions**: added Lawyer, Business Consultant and Financial Advisor. `src/config/site.js` is now the only list in application code; the database enums mirror it. Registration details are required at sign-up for CA, Company Secretary, Advocate, Lawyer and Financial Advisor.
- **Advocates and lawyers are "informational"**: no fee is published, and they are left out of the open service-request board, because responding to posted work could count as soliciting under Bar Council rules. This is a cautious reading, not legal advice; get an opinion before changing it. Clients can still find them and request a consultation from their profile.
- **Availability**: weekly hours plus a consultation length. Slots are worked out in India time minus scheduled appointments, need 2 hours' notice and reach 60 days ahead. The public endpoint returns open slots only. There are no holidays or one-off exceptions yet: block a day with an appointment.
- **A request does not reserve the slot.** Several clients can ask for the same time; the first one accepted gets it and the others need another time. Otherwise unanswered requests could block a calendar.
- **Double booking is now prevented under simultaneous requests** with a per-person database lock, for manual appointments as well as bookings. A clash returns 409 (it was 400).
- **Rescheduling needs both sides.** A new time is a proposal; the agreed time stays until the other side accepts. For the same reason, the calendar cannot move an appointment that came from a client's consultation (409 `needs_client_agreement`). Cancelling or completing from the calendar updates the consultation.
- **Accepting** a request creates or reactivates the client record and adds the appointment. Without a requested time, the request is accepted with "time to be agreed" and either side can suggest one.
- **Service requests**: a client describes the need; verified, listed professionals of that profession accept with a message and optional fee (up to 10 responses); the client chooses one. Choosing creates the client record and a task in the professional's workspace.
- **Contact details** (email, and phone for service requests) are shown to a professional only after a booking is agreed or they are chosen. Free text is not scanned for phone numbers.
- **Fees are indicative.** The fee published at request time is stored with the booking. There are no payments (decision 5), reviews or ratings.
- **Fixed on the way**: editing any field of an appointment reset its mode to Video.
- **Known limits**: notifications are in-app only until an email provider is chosen (no reminders); no video calling, the professional pastes a meeting link; accepted consultations are not closed automatically after they end; the dashboards show the latest 50 to 100 items without paging.


## Phase 7: practice management and CRM (2026-12-25)

- **Tax ids**: a GSTIN is checked for format, for its check digit, and against the PAN it contains; it is unique within a practice. The PAN is masked in every page and response. `POST /api/clients/:id/pan` returns it in full, needs `clients:write` and writes an audit record. The PAN is **not** encrypted by the application (a GSTIN contains it anyway); rely on disk encryption at the database host.
- **Aadhaar numbers are never stored in a field.** The GST template asks for a *masked* Aadhaar copy as a document. Get advice before collecting unmasked copies.
- **Two kinds of note**: "Summary" is one text on the client; the Notes tab has dated entries with an author. Both are internal. Authors edit their own notes; managers can delete any.
- **Services** are catalogue services or the practice's own. Only active catalogue services can appear on the public profile (a database constraint enforces it). Assigning a service to a client copies its name, fee and deliverables, so later changes do not alter agreed work. Fees of advocates and lawyers are for their own records and are never published.
- **Completion rules**: a task needs its whole checklist ticked, and a client's service needs every deliverable ticked. Deadlines last until the end of the day in India.
- **Repeating tasks**: finishing one creates the next, dated from the original due date (31 January, 28 February, 31 March). There is no background scheduler, so nothing is created while the current task is open, and a missed period is not skipped. The series ends at its end date, when repeating is switched off, when the open task is deleted, or when the client is archived.
- **Workflow templates** mix team tasks and document requests. Starting one is all-or-nothing and sends the client one message. Editing a template does not touch work already started. Built-in templates (`src/data/workflow-templates.js`: GST registration, GST return, income tax return, company registration) are copied into the practice. They organise work; they are not checked legal checklists.
- **Offline clients**: a team member can attach a file they received by email or in person to an open request.
- **Team**: owners add verified professionals by email. People in several practices choose one in the header; the cookie is a preference only, and membership is checked on every page load. A member limited to assigned clients sees only those clients' records, tasks, services and documents, their own tasks, and new enquiries. Removing a member returns their open tasks to "Unassigned".
- **Fixed on the way**: partial updates silently restored defaults. For example, renaming a finished task reopened it, and editing a client cleared the tags. `patchOf()` in `src/server/schema.js` must be used for every PATCH schema; `tests/practice.test.js` checks this.
- **Known limits**: no email or reminder for deadlines (in-app only), no import or export of clients, no invoicing or payments, no time tracking, no invitations for people without an account; steps in a workflow do not block one another; viewers still see answer buttons on consultations and service requests, which the API refuses.


## Phase 8: secure document management (2026-12-25)

- **Folders**: every client has one folder; inside it, documents have one of ten categories (the nine requested plus Other) and an optional free-text folder such as "FY 2026-27". The practice's own files are separate, and members limited to assigned clients do not see them.
- **Review**: everything a client sends starts as "To review". Files the practice uploads need no review unless marked "received from the client". A decision names the version that was looked at, so it cannot land on a newer one. Any new version of a reviewed document goes back to "To review".
- **Rejection needs a reason**, which the client sees. The replacement becomes a new version of the same document. A rejected file that was not requested gets a request automatically, so clients always replace files in one place. Deleting a file that was never approved reopens its request.
- **Workflow progress**: a document step counts as finished once a file has arrived and has not been rejected.
- **Comments** are for the team only unless marked visible to the client, which requires a shared document. They cannot be edited or deleted, to keep the record intact.
- **Clients see the latest version only** (older ones are listed but not downloadable), and only documents shared with them.
- **History** shows every change to anyone who can read the document. Who previewed or downloaded a file is shown to managers and owners only (`documents:audit`).
- **Preview** works for PDF, images and plain text, on request, through the same 60-second links; it is logged separately from downloads. Other types are download only.
- **Upload checks**: the extension must match the type, and DOCX and XLSX must really contain a Word or Excel document without macros. After the upload, the file is copied to a new storage key before it is checked, because the upload link stays valid for 5 minutes and could otherwise be used to swap a checked file. With S3, add a lifecycle rule that removes unfinished uploads.
- **Known limits**: no malware scanning until Phase 13 (old DOC and XLS files can contain macros); no automatic deletion after a retention period; no reminders for overdue requests; clients cannot send files that were not requested; notifications are in-app only.


## Phase 9: appointments, calendar and communication (2026-12-25)

- **Who can move an appointment.** The practice moves its own appointments directly and the client is told the old and new time. A client's new time is a request: the booked time stands until the practice accepts. Appointments that came from a consultation still need both sides (Phase 6). Moving keeps the length.
- **Time off** (whole days or part of a day) removes slots. It does not cancel appointments already booked. There are still no one-off *extra* hours.
- **Times typed into forms are India time**, whatever the computer's time zone is.
- **Reminders**: each person picks 1 day, 3 hours, 1 hour and/or 15 minutes before (1 day and 1 hour by default). A lead time that had already passed when the time was agreed is skipped. A moved appointment gets fresh reminders. Nobody gets the same reminder twice, even with several servers.
- **Deadlines** come as one message a day, from 9 am India time: tasks due yesterday, today or tomorrow go to the assignee (owners, if nobody is assigned), requested documents to the client.
- **Everything appears in the app; email and push are extra** and can be switched off per topic. Emails and push never contain message text. A message email waits 5 minutes and is dropped if the message was read. New postings on the service-request board are in-app only.
- **Sending is separate from the request.** A notification and its emails/pushes are saved first and sent by a background job, with retries after 1, 5, 30 and 120 minutes, so a broken mail server never breaks a booking.
- **Background jobs** run inside the web server by default. On hosting without a permanent process set `JOBS=external` and call `POST /api/jobs/run` every minute.
- **Push** needs the VAPID keys and HTTPS. On iPhone it works only for the installed app. Logging out disconnects that device; a password change or reset disconnects all of them. The server only contacts the push services of Google, Mozilla, Microsoft and Apple.
- **Desktop alerts** show while the app or a tab is open. Electron has no web push, so the desktop app relies on these (see `desktop/README.md`).
- **Messaging** is between a client with an account and the practice. An open conversation checks for new messages every 5 seconds and the bell every 30 seconds. These automatic requests do not keep a session alive.
- **Menu links are not prefetched.** Signed-in pages are rendered per person, so Next.js ran every menu page on the server each time one page was opened (33 requests, now 5).
- **`DATABASE_POOL_MAX`**: the embedded development database is several times faster over one connection. Production keeps the default of 10.
- **Known limits**: nothing is emailed until `SMTP_URL` is set, including sign-up and password links; no SMS or WhatsApp; no attachments in chat (use Documents); no sync with Google or Outlook, only a downloadable calendar file; no built-in video calls; old delivery records are not removed automatically.


## Phase 11: Windows desktop app (2026-12-26)

- **A hardened window around the web app.** All screens, logins and data come from the shared server. The server address is fixed when the installer is built. The app opens at the professional workspace; clients and administrators who sign in land in their own area.
- **Standard Windows frame and menus** instead of the custom title bar planned in Phase 1: it works with every Windows setting, scaling and screen reader without extra code. Ctrl+1 to Ctrl+9 open the main sections.
- **Closing keeps it running in the tray**, because Electron has no web push and appointment alerts need a running app. A message explains this the first time, and the File menu can turn it off. "Start with Windows" is off by default.
- **Security**: sandbox, context isolation, no Node in pages, three bridge functions that check the caller, navigation limited to the server, other links open in the browser (HTTPS, mail and phone only), camera, location and other devices refused, only document types can be saved, saved files keep the "from the internet" mark, tamper checks on the program files, encrypted cookies.
- **Content Security Policy** now covers the website too. Inline scripts stay allowed: Next.js builds pages ahead of time, and forbidding them would mean rendering every public page on each visit.
- **Fixed on the way**: a login sent before the page had loaded put the password into the address and the server log. All scripted forms now use `method="post"`.
- **Installer** for the current user, no administrator password. Uninstalling removes the sign-in and settings; an update keeps them.
- **Updates** are downloaded in the background and installed after a yes, or when the app is closed. In a signed build Windows' signature check protects them as well as HTTPS and the file hash. Publishing steps: `desktop/README.md`.
- **Needed before release**: the hosted web address, a code-signing certificate, a place for the update files, and a final name and app id.
- **Known limits**: Windows x64 only; nothing works without a connection; no command palette, status bar or drag out to Explorer; no central (MSI) installation for large offices.


## Phase 12: administration, ITR interest and plans (2026-12-26)

- **Administrators see accounts and numbers, not work.** Client records, documents, messages and notes of a practice are never shown in the admin area. Verification papers are, and each look is logged.
- **Approving needs three confirmations**: qualifications, registration details, documents. They are stored with the decision. The page warns when the number differs from the one given at sign-up, when another account submitted the same number, and when qualifications were edited after submission. Checking the regulator's register is still done by hand.
- **Verification can be withdrawn** (a lapsed registration, for example). The profile leaves the directory, and the professional can apply again.
- **Reinstating** someone who never confirmed their email puts them back at that step.
- **ITR is interest only.** The public page says "coming soon", asks for contact details and the *financial year*, and never for PAN, income or documents. Nothing prepares or files a return. The old assessment-year column was converted (2026-27 became 2025-26).
- **Consent**: people agree to be contacted and to have their details passed to a professional. Without that, an enquiry cannot be passed on. Administrators can delete an enquiry for good. There is no automatic deletion yet.
- **ITR enquiries go to listed, verified professionals who accept clients, but not to advocates or lawyers**, whose conduct rules restrict soliciting work.
- **Plans** follow the PRD: Free (1 person, 5 clients, 1 GB), Practice (1 person, 20 GB), Firm (15 people, 200 GB), Enterprise (no limits). They are rows in the database, edited under Admin > Plans. **Prices are empty** because the PRD has only indicative ranges.
- **Limits are measured but switched off.** Nobody can buy more yet, so enforcing them would leave practices stuck. When switched on, a practice at a limit cannot add more; nothing it has is removed. A client who chooses a professional is never blocked by that professional's plan, but a client's upload is, when the practice's storage is full.
- **Storage** counts documents, their older versions and deleted documents whose files are kept. Verification papers and profile photos do not count.
- **An administrator can give a plan** free of charge, with or without a last day. Owners are warned a week before the end.
- **A practice without a subscription is on Free.** Whether a plan counts is worked out from its dates on every use, so a stopped background job never extends one.
- **Billing is not active, and cannot be switched on by a setting.** There is no payment provider in the code, no price on any screen for professionals, and no buy button. The rules are written and tested with a stand-in: renewal dates that do not drift, upgrades at once, downgrades and cancellation at the renewal date, 7 days of grace after a failed payment, and repeated messages from the provider counted once.
- **Before billing goes live**: choose the provider (the PRD suggests Razorpay); write its adapter in `src/server/billing.js` and a webhook route that checks signatures; add the buying screens; set prices; decide on refunds and on credit for the unused part when upgrading; GST invoices; legal terms; then test purchase, renewal, failed card, upgrade, downgrade, cancellation and repeated webhooks in the provider's test mode.
- **Known limits**: one level of administrator; no export of reports or enquiries; no invoices or coupons. (The contact form was connected in Phase 13.)

## Phase 10: installable app and working offline (2026-12-26)

- **The browser's shared cache holds public files only**: the empty offline page, scripts, styles and icons. Pages of signed-in people, API answers and documents never go in.
- **What can be read offline is a small copy of lists** (tasks, appointments, consultations, document names and requests), kept encrypted in the browser's database with a key that scripts cannot export. It leaves out file contents, messages, notes, meeting links, descriptions, tax numbers, fees and contact details.
- **The copy is deleted** after 3 days without a connection, on logout, when access is refused, when switched off in Settings, and when somebody else signs in on the device. Unsent changes of the earlier person stay encrypted for them for up to 14 days.
- **On by default only in the installed app.** In a browser tab, which may be a shared computer, the person switches it on in Settings. Administrators never have an offline copy.
- **What can be prepared offline**: new tasks, task status, checklist ticks, client notes, document uploads. Everything else needs a connection, because it depends on what others do at the same moment (booking, accepting, messages).
- **Sending is safe to repeat**, since an answer can get lost on the way: new records carry their own id and uploads are recognised by their file. If somebody changed the same task meanwhile, the person decides. Changes are never sent under another person's login.
- **Waiting changes are sent while the app is open, or the next time it is opened.** Sending with the app closed is not possible on iPhones and was left out everywhere, so that it behaves the same.
- **Updates** wait until the person presses "Update now", so nobody loses a half-filled form.
- **Phones**: a bottom bar with the four main places and "More"; larger touch areas; 16 px inputs, so iPhones do not zoom in.
- **Limits**: encryption protects the stored data, not a device that is unlocked and signed in. Browsers may clear storage when space is short. At most 200 changes and 100 MB of files can wait. Finding a professional needs a connection. The Windows app keeps its own offline page.
- **Needed before release**: HTTPS, and `VAPID` keys for push messages. On iPhones push works only in the installed app (iOS 16.4 or later).

## Phase 13: testing and launch preparation (2026-12-26)

- **Tests run on a real PostgreSQL and on the production build.** The journey (`tests/e2e`) goes from registration to the finished service in real browsers, uses one account on the website, the installed web app and the Windows program at the same time, and ends with a restored backup. Only services we do not own are replaced: storage, mail server and scanner. The stand-in storage is as strict as S3 where we once got it wrong (checksums, expired links).
- **Every endpoint is found and tried automatically.** A new endpoint that answers without sign-in fails the tests until somebody puts it on the public list on purpose.
- **Uploads fail closed**: no answer from the virus scanner, no document.
- **One server with Docker Compose** is the first deployment: cheap, easy to understand, easy to move. All state is in PostgreSQL and the bucket, so more servers or a managed database can follow without changing the program.
- **Backups are encrypted before they leave the server**, with a key of their own, and leave out sign-ins. Files are protected by the bucket's versions.
- **Measured with a practice of 2,000 clients.** This led to three indexes, to reading only the last message of each conversation, to forms that are built when opened, and to pages of folders.
- **Not live.** Going online needs accounts, a domain, a certificate and legal texts that only the owner can provide. `scripts/launch-check.mjs` says what is missing.
