# Backend API Reference

Base URL: the app origin (`APP_URL`). All endpoints are Next.js Route Handlers under `/api`, JSON in and out. The same API serves the website, PWA and the desktop app.

## Conventions

**Authentication.** Cookie session (`session`, HttpOnly, SameSite=Lax, `Secure` in production). Obtain it with `POST /api/auth/login`. Only a SHA-256 hash of the token is stored server-side; sessions expire after 8 h of inactivity or 30 days absolute, and are revoked on logout, password reset/change and suspension. Unverified emails can log in and use their own account (`/api/auth/me`, `/api/users/me`); every other endpoint returns `403 email_not_verified`.

**CSRF.** State-changing requests carrying an `Origin` header must match `APP_URL`, otherwise `403`.

**Workspace context.** Professional endpoints act on one workspace: the `x-workspace-id` header, or implicitly the user's only workspace. A user in several workspaces (for example their own practice plus a firm they staff) must send the header. Links that cannot carry a header (calendar files) may use `?ws=<id>` on GET. Membership is always re-checked; a foreign id returns `403`.

**Access levels** in the table below: `public`, `signed-in` (any verified user; client-portal and notification endpoints scope results to the caller), `workspace member` with the required permission, `super admin`.

**Roles and permissions.** `VIEWER` read-only; `STAFF` day-to-day client work (optionally limited to assigned clients via `restrictToAssigned`); `MANAGER` plus delete/assign clients, services, templates, member list; `OWNER` plus member and workspace management. Defined in `src/server/policy.js`, covered by `tests/policy.test.js`.

**Errors.** Uniform body, with `x-request-id` header:
```json
{ "error": { "code": "validation_error", "message": "Invalid input", "details": [{ "path": "email", "message": "…" }], "requestId": "…" } }
```
Codes: `validation_error` 400, `unauthorized` 401, `forbidden`/`email_not_verified` 403, `not_found` 404 (also used instead of 403 when revealing a record's existence would leak information), `conflict` 409, `too_large` 413 (JSON bodies end at 1 MB; files go straight to the storage), `file_rejected` 422, `scan_unavailable` 503 (try again), `rate_limited`/`account_locked` 429 (with `Retry-After`), `internal_error` 500 (generic; details only in logs).

**Pagination.** `?limit=25` (max 100) and `?cursor=<id>`; responses `{ "items": [...], "nextCursor": "<id>|null" }`. Messages come newest page first, each page oldest to newest; there `nextCursor` leads to *earlier* messages.

**Automatic requests.** Polling sends `x-background: 1`, so an open tab does not count as activity and the session still expires.

**Rate limits.** Postgres-backed fixed windows: register 10/h/IP, login 20/15 min/IP and 8/15 min/email, account lock after 5 failures (15 min), password reset 3/h/email, uploads 120/h/user, consultation requests 10/day/user, service requests 10/day/user, responses 60/day/workspace, slot lookups 120/min/IP, messages 120/h/user, ITR enquiries 5/h/IP.

**Tenant isolation.** Every workspace query goes through `tenantDb(workspaceId)`, which injects `workspaceId` into filters and created rows and forbids `upsert` on tenant tables. Foreign ids in payloads (client, assignee, file) are validated. Cross-tenant access is covered by `tests/api/tenancy.test.js`. See limits below.

## File upload and download flow

Content never passes through the API: metadata lives in PostgreSQL (`stored_files`), bytes in private object storage.

1. `POST /api/files` `{ filename, mimeType, size, purpose: "document"|"verification" }` returns `{ file, upload: { url, method, headers, fields } }` (URL valid 5 minutes; size is part of the signature on S3).
2. Send the bytes to `upload.url`: a `PUT` of the raw bytes, or, when `fields` is present, a `POST` of a form holding those fields and then `file` (Cloudinary).
3. `POST /api/files/:id/complete` verifies the stored size and magic bytes against the declared type; mismatches are deleted and marked `REJECTED` (422).
4. Attach the file: `POST /api/documents` (`fileId`), `POST /api/documents/:id/versions`, `POST /api/professionals/me/verification`, or `POST /api/portal/document-requests/:id/fulfil`.
5. Download: `GET /api/documents/:id/download` (or the portal / admin equivalent) returns `{ url, expiresInSeconds: 60 }` and writes an audit record. A client's request flow uses `POST /api/portal/document-requests/:id/upload` in place of step 1.

Add `?preview=1` to a download endpoint for a link the browser shows in place (PDF, images, plain text; otherwise 415 `no_preview`), logged as `file.preview`.

Reviews: `POST /api/documents/:id/review` `{ decision: "APPROVE"|"REJECT", version, note }`; `note` is required to reject, and 409 `newer_version` means another version arrived. Requests carry a `state`: `OPEN`, `SUBMITTED`, `REJECTED`, `DOC_APPROVED`, `FULFILLED` or `CANCELLED`. A client answers `OPEN` and `REJECTED` requests through the same upload and fulfil endpoints.

Allowed types: PDF, PNG, JPEG, WebP, DOC/DOCX, XLS/XLSX, CSV, TXT; max 25 MB (also a database CHECK constraint). SVG, HTML and ZIP are refused. Storage keys are random UUIDs; filenames never appear in paths. Documents are soft-deleted (access removed, content retained).

**Drivers** (`STORAGE_DRIVER`):

- `local` — development only: files in `.storage/`, HMAC-signed expiring URLs served by `/api/storage/local`, refused in production.
- `s3` — AWS S3 or S3-compatible such as R2 or MinIO; configure `S3_BUCKET`, `S3_REGION`, optional `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`. The bucket must be private with default encryption and public access blocked.
- `cloudinary` — configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. Every object is a `raw` asset of type `authenticated`, which Cloudinary refuses to serve from an ordinary address. Three things differ from S3 and are handled in `src/server/storage/cloudinary.js`:
  - Cloudinary's signed *delivery* URLs never expire, so downloads use its download API (`private_download_url`) with an `expires_at` instead.
  - The browser uploads with a signed `POST` form rather than a `PUT`, and Cloudinary cannot sign a size limit, so the declared size is only enforced afterwards, at step 3.
  - There is no copy operation, so step 3 re-uploads the object from a short-lived link to itself; if Cloudinary refuses that, the object is moved instead.

  `node scripts/launch-check.mjs` exercises all of this against the real account, including whether the object really landed private.

## Endpoints

Generated from the route files (`src/app/api/**/route.js`); regenerate with the script in the commit that added this file if routes change.

| Method | Path | Access |
|---|---|---|
| GET | `/api/activity` | workspace member (`activity:read`) |
| GET | `/api/admin/audit-logs` | super admin |
| POST | `/api/admin/categories` | super admin |
| PATCH | `/api/admin/categories/:id` | super admin |
| GET | `/api/admin/consultations` | super admin |
| GET | `/api/admin/itr-enquiries` | super admin |
| PATCH | `/api/admin/itr-enquiries/:id` | super admin |
| DELETE | `/api/admin/itr-enquiries/:id` | super admin |
| GET | `/api/admin/plans` | super admin |
| PATCH | `/api/admin/plans/:id` | super admin |
| GET | `/api/admin/professionals` | super admin |
| GET | `/api/admin/reports` | super admin |
| POST | `/api/admin/services` | super admin |
| PATCH | `/api/admin/services/:id` | super admin |
| GET | `/api/admin/settings` | super admin |
| PATCH | `/api/admin/settings` | super admin |
| GET | `/api/admin/users` | super admin |
| GET | `/api/admin/users/:id` | super admin |
| PATCH | `/api/admin/users/:id` | super admin |
| POST | `/api/admin/users/:id` | super admin |
| GET | `/api/admin/verifications` | super admin |
| GET | `/api/admin/verifications/:id` | super admin |
| PATCH | `/api/admin/verifications/:id` | super admin |
| GET | `/api/admin/verifications/:id/files/:fileId` | super admin |
| PUT | `/api/admin/workspaces/:id/plan` | super admin |
| GET | `/api/appointments` | workspace member (`appointments:read`) |
| POST | `/api/appointments` | workspace member (`appointments:write`) |
| GET | `/api/appointments/:id` | workspace member (`appointments:read`) |
| PATCH | `/api/appointments/:id` | workspace member (`appointments:write`) |
| GET | `/api/appointments/:id/calendar` | workspace member (`appointments:read`) |
| POST | `/api/appointments/:id/proposal` | workspace member (`appointments:write`) |
| POST | `/api/auth/forgot-password` | public |
| POST | `/api/auth/login` | public |
| POST | `/api/auth/logout` | public |
| GET | `/api/auth/me` | signed-in |
| POST | `/api/auth/register` | public |
| POST | `/api/auth/resend-verification` | signed-in |
| POST | `/api/auth/reset-password` | public |
| POST | `/api/auth/verify-email` | public |
| GET | `/api/categories` | public |
| GET | `/api/clients` | workspace member (`clients:read`) |
| POST | `/api/clients` | workspace member (`clients:write`) |
| DELETE | `/api/clients/:id` | workspace member (`clients:delete`) |
| GET | `/api/clients/:id` | workspace member (`clients:read`) |
| PATCH | `/api/clients/:id` | workspace member (`clients:write`) |
| POST | `/api/clients/:id/assignments` | workspace member (`clients:assign`) |
| DELETE | `/api/clients/:id/assignments/:userId` | workspace member (`clients:assign`) |
| GET, POST | `/api/clients/:id/notes` | workspace member (`clients:read` / `clients:write`) |
| PATCH, DELETE | `/api/clients/:id/notes/:noteId` | workspace member (`clients:write`), the author; managers may delete |
| POST | `/api/clients/:id/pan` | workspace member (`clients:write`), audited |
| GET, POST | `/api/clients/:id/services` | workspace member (`clients:read` / `clients:write`) |
| GET | `/api/clients/:id/workflows` | workspace member (`tasks:read`) |
| PATCH | `/api/client-services/:id` | workspace member (`clients:write`) |
| PATCH | `/api/client-services/:id/deliverables` | workspace member (`clients:write`) |
| GET | `/api/consultations` | signed-in |
| POST | `/api/consultations` | signed-in |
| PATCH | `/api/consultations/:id` | signed-in |
| GET | `/api/service-requests` | signed-in |
| POST | `/api/service-requests` | client accounts |
| PATCH | `/api/service-requests/:id` | signed-in (own request) |
| GET | `/api/professionals/:slug/slots` | public |
| GET, PUT | `/api/professionals/me/availability` | professionals |
| GET, POST | `/api/professionals/me/time-off` | professionals |
| DELETE | `/api/professionals/me/time-off/:id` | professionals |
| GET | `/api/conversations` | workspace member (`messages:read`) |
| POST | `/api/conversations` | workspace member (`messages:write`) |
| GET | `/api/conversations/:id/messages` | workspace member (`messages:read`) |
| POST | `/api/conversations/:id/messages` | workspace member (`messages:write`) |
| POST | `/api/conversations/:id/read` | workspace member (`messages:read`) |
| GET | `/api/document-requests` | workspace member (`documents:read`) |
| POST | `/api/document-requests` | workspace member (`docrequests:write`) |
| PATCH | `/api/document-requests/:id` | workspace member (`docrequests:write`) |
| POST | `/api/document-requests/batch` | workspace member (`docrequests:write`) |
| POST | `/api/document-requests/:id/fulfil` | workspace member (`documents:write`) |
| GET | `/api/documents` | workspace member (`documents:read`) |
| POST | `/api/documents` | workspace member (`documents:write`) |
| DELETE | `/api/documents/:id` | workspace member (`documents:delete`) |
| GET | `/api/documents/:id` | workspace member (`documents:read`) |
| PATCH | `/api/documents/:id` | workspace member (`documents:write`) |
| GET | `/api/documents/:id/download` | workspace member (`documents:read`) |
| POST | `/api/documents/:id/versions` | workspace member (`documents:write`) |
| POST | `/api/documents/:id/review` | workspace member (`documents:write`) |
| GET | `/api/documents/:id/comments` | workspace member (`documents:read`) |
| POST | `/api/documents/:id/comments` | workspace member (`documents:write`) |
| GET | `/api/documents/:id/history` | workspace member (`documents:read`) |
| GET | `/api/documents/folders` | workspace member (`documents:read`) |
| POST | `/api/files` | public |
| POST | `/api/files/:id/complete` | signed-in |
| GET | `/api/health` | public: `{ status, database, jobs, time }`; 503 when the database is away or background jobs have stopped |
| GET | `/api/itr-enquiries` | workspace member (`itr:read`) |
| POST | `/api/itr-enquiries` | public |
| POST | `/api/contact` | public: `name`, `email`, `message`; 503 while no contact email or mail server is set |
| PATCH | `/api/itr-enquiries/:id` | workspace member (`itr:write`) |
| GET | `/api/notifications` | signed-in |
| PATCH | `/api/notifications/:id` | signed-in |
| POST | `/api/notifications/read-all` | signed-in |
| GET | `/api/notifications/summary` | signed-in |
| GET, PUT | `/api/notifications/settings` | signed-in |
| PUT, DELETE | `/api/push` | signed-in |
| POST | `/api/push/status` | signed-in |
| POST | `/api/jobs/run` | `Authorization: Bearer <CRON_SECRET>` |
| GET | `/api/portal/appointments` | signed-in |
| PATCH | `/api/portal/appointments/:id` | signed-in |
| GET | `/api/portal/appointments/:id/slots` | signed-in |
| GET | `/api/portal/appointments/:id/calendar` | signed-in |
| GET | `/api/portal/conversations` | signed-in |
| POST | `/api/portal/conversations` | signed-in |
| GET | `/api/portal/conversations/:id/messages` | signed-in |
| POST | `/api/portal/conversations/:id/messages` | signed-in |
| POST | `/api/portal/conversations/:id/read` | signed-in |
| GET | `/api/portal/document-requests` | signed-in |
| POST | `/api/portal/document-requests/:id/fulfil` | signed-in |
| POST | `/api/portal/document-requests/:id/upload` | signed-in |
| GET | `/api/portal/documents` | signed-in |
| GET | `/api/portal/documents/:id` | signed-in |
| POST | `/api/portal/documents/:id/comments` | signed-in |
| GET | `/api/portal/documents/:id/download` | signed-in |
| GET | `/api/portal/tasks` | signed-in |
| GET | `/api/portal/workspaces` | signed-in |
| GET | `/api/professionals` | public |
| GET | `/api/professionals/facets` | public |
| GET | `/api/professionals/:slug` | public |
| GET | `/api/professionals/:slug/photo` | public |
| GET | `/api/professionals/me` | signed-in |
| PATCH | `/api/professionals/me` | signed-in |
| POST | `/api/professionals/me/verification` | signed-in |
| GET | `/api/services` | public |
| GET | `/api/storage/local` | public |
| PUT | `/api/storage/local` | public |
| GET | `/api/task-templates` | workspace member (`templates:read`) |
| POST | `/api/task-templates` | workspace member (`templates:write`) |
| DELETE | `/api/task-templates/:id` | workspace member (`templates:write`) |
| GET, PATCH | `/api/task-templates/:id` | workspace member (`templates:read` / `templates:write`) |
| POST | `/api/task-templates/starters` | workspace member (`templates:write`) |
| GET | `/api/tasks` | workspace member (`tasks:read`) |
| POST | `/api/tasks` | workspace member (`tasks:write`) |
| DELETE | `/api/tasks/:id` | workspace member (`tasks:write`) |
| GET | `/api/tasks/:id` | workspace member (`tasks:read`) |
| PATCH | `/api/tasks/:id` | workspace member (`tasks:write`) |
| PATCH | `/api/tasks/:id/checklist` | workspace member (`tasks:write`) |
| POST | `/api/tasks/from-template` | workspace member (`tasks:write`) |
| GET | `/api/users/me` | signed-in |
| PATCH | `/api/users/me` | signed-in |
| POST | `/api/users/me/password` | signed-in |
| GET | `/api/workspace/consultations` | workspace member (`clients:read`) |
| PATCH | `/api/workspace/consultations/:id` | workspace member (`clients:write`) |
| GET | `/api/workspace/service-requests` | workspace member (`clients:read`), verified and listed |
| PATCH | `/api/workspace/service-requests/:id` | workspace member (`clients:write`), chosen professional |
| PUT, DELETE | `/api/workspace/service-requests/:id/offer` | workspace member (`clients:write`), verified and listed |
| GET | `/api/workspace/service-offers` | workspace member (`clients:read`) |
| GET | `/api/workspace/services` | workspace member (`services:read`) |
| POST | `/api/workspace/services` | workspace member (`services:write`) |
| DELETE | `/api/workspace/services/:id` | workspace member (`services:write`) |
| PATCH | `/api/workspace/services/:id` | workspace member (`services:write`) |
| GET | `/api/workspaces` | signed-in |
| GET | `/api/workspaces/current` | workspace member (`clients:read`) |
| PUT | `/api/workspaces/active` | signed-in, member of that workspace |
| PATCH | `/api/workspaces/current` | workspace member (`workspace:manage`) |
| GET | `/api/workspaces/current/subscription` | workspace member (`billing:manage`) |
| POST | `/api/workspaces/current/subscription` | workspace member (`billing:manage`) |
| PATCH | `/api/workspaces/current/subscription` | workspace member (`billing:manage`) |
| GET | `/api/workspaces/members` | workspace member (`members:read`) |
| POST | `/api/workspaces/members` | workspace member (`members:manage`) |
| DELETE | `/api/workspaces/members/:id` | workspace member (`members:manage`) |
| PATCH | `/api/workspaces/members/:id` | workspace member (`members:manage`) |

Notes: `POST /api/auth/register` answers identically whether or not the email exists. Verification and reset links are sent over SMTP (`SMTP_URL`); without it, development shows them in `/dev/outbox` and production sends nothing. `GET /api/professionals` is public and returns only verified, opted-in professionals and public fields; advocates are listed informationally without fees.

## Data model

Defined in `prisma/schema.prisma`; migrations in `prisma/migrations` (`init`, `core_domain`). Tables: `users`, `sessions`, `auth_tokens`, `workspaces`, `memberships`, `professional_profiles`, `verification_submissions`, `verification_documents`, `categories`, `services`, `workspace_services`, `client_profiles`, `client_records`, `client_assignments`, `client_notes`, `client_services`, `workflows`, `consultation_requests`, `availability_rules`, `service_requests`, `service_offers`, `stored_files`, `documents`, `document_versions`, `document_requests`, `document_comments`, `tasks`, `task_templates`, `appointments`, `conversations`, `messages`, `conversation_reads`, `notifications`, `notification_deliveries`, `notification_settings`, `push_subscriptions`, `time_off`, `activity_logs`, `itr_enquiries`, `platform_settings`, `plans`, `subscriptions`, `subscription_events`, `audit_logs`, `rate_limit_buckets`. Roles are the `UserRole` enum (platform) plus `WorkspaceRole` (per membership). Indexes cover every foreign key and the main list queries (workspace + status + date). CHECK constraints: appointment end after start, file size 0 to 25 MB, experience 0 to 80, non-negative fees, and "request is fulfilled iff it points at a document".

## Known limits (honest list)

- **No PostgreSQL row-level security.** Isolation is enforced in the application layer (scoped client plus validated references plus tests). RLS needs a non-superuser application role and a per-request `set_config`. See docs/13-security-report.md.
- **Virus scanning needs a scanner** (`CLAMAV_HOST`). With one, `READY` also means "no known malware"; when it does not answer, completing an upload gives `503 scan_unavailable` and can be repeated. Without one, `READY` means only that size and content type were verified.
- **Email needs an SMTP account** (`SMTP_URL`, `MAIL_FROM`). Without one, production sends no email, including verification and reset links.
- No invitation of not-yet-registered staff or clients, no two-step sign-in, no breached-password check, no data export/erasure endpoints.
- Admin accounts are created with `npm run admin:create` on the server (no sign-up path by design).

## Public directory (Phase 4)

`GET /api/professionals` filters (all optional): `q` (name, headline, city, state, expertise tag, service name), `profession`, `category` (slug), `service` (slug), `expertise`, `city`, `state`, `language`, `feeMin`, `feeMax`, `available=1` (accepting new clients), `sort` (`newest`, `experience`, `fee_low`, `fee_high`), `page`, `pageSize` (max 48). Returns `{ items, total, page, pageSize, pageCount }` (offset paging, replacing the earlier cursor).

- Fee filters and fee sorting only match professionals who publish fees; advocates never match, so a hidden fee cannot be inferred from results.
- `GET /api/professionals/facets` lists the cities, states, languages, expertise tags and categories to offer in filters.
- `GET /api/professionals/:slug/photo` redirects (302) to a 2-minute signed URL for the profile photo. Upload with `POST /api/files` (`purpose: "profile-photo"`, PNG/JPEG/WebP, max 5 MB), complete it, then `PATCH /api/professionals/me` with `photoFileId`.
- New profile fields on `PATCH /api/professionals/me`: `qualifications`, `expertise`, `acceptingClients`, `availabilityNote`, `photoFileId`.

## Registration and verification (Phase 5)

`POST /api/auth/register` body: `email`, `password` (12+), `name`, `phone` (Indian mobile), `city`, optional `state`, `accountType` (`CLIENT` or a profession; `SUPER_ADMIN` is rejected), `acceptTerms: true`. Professionals also send `qualifications[]`, `experienceYears` and, for `CHARTERED_ACCOUNTANT`, `COMPANY_SECRETARY`, `ADVOCATE`, `LAWYER` and `FINANCIAL_ADVISOR`, `registrationBody` and `registrationNumber`.

Verification statuses: `PENDING`, `UNDER_REVIEW`, `MORE_INFO_REQUESTED`, `APPROVED` (shown as Verified), `REJECTED`. `PATCH /api/admin/verifications/:id` takes `decision`: `START_REVIEW` (Pending only), `APPROVE`, `REJECT`, `REQUEST_INFO` (the last two need a `note`).

## Marketplace workflows (Phase 6)

**Slots**: `GET /api/professionals/:slug/slots?days=14` returns `{ consultationMinutes, items: [{ startsAt, endsAt }] }`, open times only. `PUT /api/professionals/me/availability` replaces the week: `{ consultationMinutes, rules: [{ weekday (0 = Sunday), startMin, endMin }] }`, in minutes from midnight India time.

**Consultations**: `POST /api/consultations` takes `professionalSlugs`, and optional `serviceSlug`, `message`, `mode` and `startsAt` (must be an open slot; replaces `preferredAt`). Status: `PENDING` to `ACCEPTED`, `DECLINED` or `CANCELLED`; `ACCEPTED` to `COMPLETED`, `NO_SHOW` or `CANCELLED`.

| `action` | Client | Professional |
|---|---|---|
| `ACCEPT`, `DECLINE` (`note`) | | while pending |
| `PROPOSE_TIME` (`startsAt`, `note`) | pending: changes the request; accepted: suggests a time | suggests a time |
| `ACCEPT_TIME`, `DECLINE_TIME` (`note`) | answers the other side's suggestion | same |
| `CANCEL` (`note`) | pending, or accepted before the start | accepted, before the start |
| `COMPLETE`, `NO_SHOW` | | once the start time has passed |

**Service requests**: `POST /api/service-requests` takes `title`, `description`, `profession`, and optional `serviceSlug`, `city`, `budgetMax`, `neededBy`. The client then sends `{ action: "CHOOSE", offerId }`, `CANCEL` or `COMPLETE`. Professionals `PUT` `{ message, fee? }` to `.../offer` (create or revise), `DELETE` it to withdraw, and `PATCH { action: "COMPLETE" }` when chosen.

A step that is not allowed in the current state returns 409. Codes: `invalid_state`, `slot_taken`, `time_passed`, `not_started`, `not_accepting`, `already_requested`, `needs_client_agreement`, `offers_full`, `too_many_open`.


## Practice management (Phase 7)

- **Clients** (`POST/PATCH /api/clients`): `displayName`, `contactPerson`, `businessName`, `type`, `email`, `phone`, `address`, `pan`, `gstin`, `tags`, `notes`. Responses contain `panMasked`, never `pan`. On create, `offeringId` assigns a service and `templateId` starts a workflow, in the same transaction. List filters: `q` (name, business, contact, email, phone, GSTIN), `status`, `tag`.
- **PATCH** changes only the fields sent; `null` clears a nullable field.
- **Tasks**: `assigneeId`, `dueAt`, `priority`, `checklist` (titles; ticks of unchanged titles are kept), `recurrence` (`WEEKLY`, `MONTHLY`, `QUARTERLY`, `HALF_YEARLY`, `YEARLY`, needs `dueAt`), `recurUntil` (`YYYY-MM-DD`), `clientVisible`, `notifyClient`, `clientServiceId`. List filters: `state` (`open`, `overdue`), `status`, `priority`, `assignee` (`me`, `none` or a user id), `clientRecordId`, `dueBefore`. Completing with an unfinished checklist returns 409 `checklist_incomplete`; completing a repeating task returns `nextDueAt`.
- **Ticking**: `PATCH .../checklist` and `.../deliverables` take `{ index, done }`.
- **Templates**: `items` is a list of `{ kind: "TASK" | "DOCUMENT_REQUEST", title, description, offsetDays, priority, checklist, clientVisible, notifyClient }`. `POST /api/tasks/from-template` with `templateId`, `clientRecordId`, and optional `startDate`, `assigneeId`, `clientServiceId` returns `{ created, workflowId }`.
- **Practice services** (`/api/workspace/services`): `serviceId` (catalogue) or `name` (own), `priceFrom`, `deliverables`, `status` (`ACTIVE`, `PAUSED`, `ARCHIVED`), `templateId`, `isListed`.
- **Client services**: `POST /api/clients/:id/services` with `offeringId`, optional `fee`, `dueAt`, `startWorkflow`. Status is `NOT_STARTED`, `IN_PROGRESS`, `ON_HOLD`, `COMPLETED` or `CANCELLED`.


## Appointments, notifications and messaging (Phase 9)

- **Move**: `PATCH /api/appointments/:id` with only `startsAt` keeps the length. `status: "CANCELLED"` accepts `cancelReason`.
- **Client actions**: `PATCH /api/portal/appointments/:id` with `{ action: "CANCEL", note? }`, `{ action: "PROPOSE_TIME", startsAt, note? }` or `{ action: "WITHDRAW_PROPOSAL" }`. The practice answers with `POST /api/appointments/:id/proposal` `{ accept, note? }`. `GET /api/portal/appointments?past=1` lists past and cancelled ones.
- **Time off**: `POST` `{ from, to?, startTime?, endTime?, note? }`, dates as `YYYY-MM-DD` and times as `HH:MM`, India time.
- **Calendar files**: `.../calendar` returns an `.ics` file.
- **Reading**: `POST .../conversations/:id/read` `{ messageId }`, the newest message on screen. It never moves backwards and clears the matching notification. Writing to a client without an account returns 409 `no_account`.
- **Settings**: `PUT /api/notifications/settings` `{ emailOff: [], pushOff: [], reminderMinutes: [] }`; minutes from 1440, 180, 60, 15.
- **Push**: `PUT /api/push` stores the browser's subscription, `DELETE` removes it, `POST /api/push/status` tells whether push is configured and whether this browser is connected to the signed-in person.

**Delivery** (`src/server/jobs`): `notification_deliveries` is an outbox with one row per email or device. `runner.js` runs every 20 seconds: `reminders.js` creates notifications (unique `dedupeKey`), `deliver.js` claims rows with `SKIP LOCKED` and sends them. Several servers can run it at once.

**Settings on the server**: `SMTP_URL`, `MAIL_FROM`; `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`npx web-push generate-vapid-keys`); `JOBS` (`inline` or `external`), `CRON_SECRET`; `DATABASE_POOL_MAX`. See `.env.example`.

## Windows app and page security (Phase 11)

- The Windows app uses the same pages, API and session cookie. There are no desktop-only endpoints. It calls `GET /api/health` while it is waiting for a lost connection.
- `window.desktop` exists only inside the app, on pages of the configured server: `version`, `download(url)` (HTTPS address, shows Save as) and `show()` (brings the window forward). Use it through `src/lib/desktop.js`; everything must also work without it.
- Every page has a Content Security Policy (`src/lib/csp.js`). It is made when the page is requested, because it contains the address of the file storage (`S3_*`, or Cloudinary).
- Forms handled by script need `method="post"` (`tests/forms.test.js`). Otherwise a click before the page has loaded puts the fields into the address.

## Administration, ITR interest and plans (Phase 12)

**Settings.** `PATCH /api/admin/settings` takes any of the keys in `src/config/platform-settings.js`; unknown keys are refused. A switched-off feature answers 403 `switched_off`.

**Users.** `POST /api/admin/users/:id` `{ action: "SIGN_OUT"|"SEND_PASSWORD_RESET"|"RESEND_VERIFICATION" }`. `PATCH` takes `{ status, reason? }`; the reason is kept in the audit log. Administrator accounts cannot be changed here.

**Verification.** `PATCH /api/admin/verifications/:id` `{ decision, note?, checks? }`. `APPROVE` needs `checks: ["QUALIFICATIONS","REGISTRATION","DOCUMENTS"]`. `REJECT`, `REQUEST_INFO` and `REVOKE` need a `note`. `REVOKE` works only on an approved submission and unlists the profile.

**Reports.** `GET /api/admin/reports?days=7|30|90|365`: counts only.

**ITR interest.** `POST /api/itr-enquiries` `{ name, email, phone?, financialYear: "2025-26", incomeSources?, message?, consent: true, professionalSlug? }`. Accepted years are the one in progress and the three before it. Administrators `PATCH` with `{ status?, adminNote?, workspaceId? }`; `workspaceId` passes the enquiry on, once, to a listed professional who accepts clients.

**Plans.** `PUT /api/admin/workspaces/:id/plan` `{ planId, endsOn?, note? }` gives a plan without charging. `GET /api/workspaces/current/subscription` returns plan and usage. `POST` (buy) and `PATCH` (cancel or resume) answer 503 `billing_unavailable`, because no payment provider exists. Going over a limit answers 403 `plan_limit`, only when `enforcePlanLimits` is on.

## Installable app and working offline (Phase 10)

| Endpoint or field | What it does |
|---|---|
| `GET /api/offline` | The small copy kept on a device: `{ userId, savedAt, data }`. Own lists only, without files, links to files, messages, notes, meeting links, descriptions, tax numbers, fees, phone numbers or emails. `private, no-store`. `403` for administrators |
| `x-user-id` header | Who prepared this change. If somebody else is signed in now, the answer is `401` and nothing is done |
| `id` in `POST /api/tasks` and `POST /api/clients/:id/notes` | Optional UUID chosen by the app. Repeating the request returns the first record; an id used elsewhere gives `409` |
| `fileId` in `POST /api/documents` and `POST /api/portal/document-requests/:id/fulfil` | Repeating the request with the same file returns the first result |
| `expectStatus` in `PATCH /api/tasks/:id` | The status the person saw. If it is different now: `409 changed_elsewhere` (unless the task already has the wanted status) |
| `title` in `PATCH /api/tasks/:id/checklist` | The text of the item the person ticked. If another item is at that place now: `409 changed_elsewhere` |
| `GET /open?to=…` | Start of the installed app: redirects to the person's own dashboard, or `appointments`, `documents`, `notifications`, `messages`, `settings`; to `/login` when signed out |
| `GET /sw.js` | The service worker, with the build's version in it |
