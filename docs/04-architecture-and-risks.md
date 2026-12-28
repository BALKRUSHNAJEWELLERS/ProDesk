# System Architecture and Technical Risk Assessment

## 1. Key architecture decisions

| Decision | Choice | Rationale |
|---|---|---|
| Backend shape | **Single Next.js app (App Router) with server Route Handlers and Server Actions**, Prisma to PostgreSQL. No separate Node service in MVP | One deployable, one codebase, one auth/business-logic layer shared by web, PWA and Electron. A separate API service adds ops cost with no MVP benefit. Business logic lives in `/src/server/*` modules, framework-agnostic, so it can be extracted later |
| Language | JavaScript (per brief) with **JSDoc types + Zod schemas** at every boundary | Keeps JS, gives runtime validation and editor type hints. TypeScript would be safer for a codebase this size; recommended but your call |
| Electron strategy | Electron shell **loads the deployed web app** (HTTPS, allow-listed origin) with a minimal preload bridge; not a bundled copy | Guarantees one UI and one logic layer, instant updates for UI, no secrets shipped. The desktop installer only updates for shell changes |
| PWA | Same Next.js app, manifest + hand-written service worker (no Workbox unless needed) | Avoids a dependency |
| Auth | Own implementation on **Argon2id** hashing and **server-side sessions stored in PostgreSQL**, HttpOnly + Secure + SameSite cookies; Electron uses the same cookie session | Revocable sessions, no JWT-in-localStorage, simple to audit. Auth.js is an acceptable alternative; decision at Phase 2 |
| Tenant isolation | App-layer scoping via a mandatory data-access layer **plus PostgreSQL Row-Level Security** | Defense in depth against a missed filter |
| Storage | S3-compatible private bucket (AWS S3 Mumbai or Cloudflare R2), server issues **pre-signed URLs, 60-120 s expiry**, uploads direct to bucket with size/type constraints | Files never proxied through app; no public bucket |
| Rate limiting | Postgres-backed token bucket in MVP; Redis (Upstash) when traffic demands | Avoids a new service at the start |
| Email/SMS | Transactional email provider (Resend/SES); SMS only for OTP/critical reminders (P2) | |
| Hosting | App: Vercel or a container host (Railway/Render/AWS ECS). DB: managed PostgreSQL (Neon/Supabase/RDS) with PITR | Recommendation is a managed container host in an India region because of data residency |

### Technologies beyond your preferred list (justified, minimal)

| Addition | Why necessary |
|---|---|
| **Zod** | Input validation at all API boundaries (security requirement) |
| **argon2** (npm) | Strong password hashing (bcrypt acceptable fallback if native builds are a problem) |
| **AWS SDK S3 client (or compatible)** | Private object storage and presigned URLs |
| **ClamAV (or provider scanning)** | Malware scanning of uploads; required for a document platform |
| **Email provider SDK** | Verification, reset, reminders |
| **Sentry (or similar)** | Error tracking |
| **Playwright + Vitest** | Testing (you asked to "test") |
| **electron-updater** | Auto-update, part of Electron Builder ecosystem |
| **Lucide icons** | Consistent icon set, tiny |

Nothing else (no Redux, no GraphQL, no tRPC, no microservices, no Kubernetes).

## 2. System architecture diagram

```mermaid
flowchart TB
  subgraph Clients
    W[Browser: Public website]
    P[PWA installed: mobile / desktop]
    E[Electron Windows app<br/>context isolation ON, nodeIntegration OFF]
  end

  subgraph Edge
    CDN[CDN / WAF / TLS]
  end

  subgraph App["Next.js application (single deployable)"]
    UI[React UI + Tailwind<br/>Server Components]
    API[Route Handlers / Server Actions]
    POL[Authorization policy layer<br/>RBAC + tenant guard]
    BL[Business logic modules<br/>clients, engagements, tasks,<br/>documents, appointments, admin]
    DAL[Data access layer<br/>Prisma + mandatory tenant filter]
    JOB[Scheduled jobs<br/>reminders, cleanup, backups check]
  end

  subgraph Data
    PG[(PostgreSQL<br/>RLS + PITR backups)]
    S3[(Private object storage<br/>pre-signed URLs only)]
  end

  subgraph External
    MAIL[Email / SMS provider]
    AV[Malware scan]
    MON[Error tracking + logs]
    PAY[Payment gateway - phase 2]
  end

  W --> CDN
  P --> CDN
  E --> CDN
  CDN --> UI
  UI --> API
  API --> POL --> BL --> DAL --> PG
  BL --> S3
  BL --> MAIL
  S3 --> AV
  JOB --> BL
  API --> MON
  BL -.-> PAY
  P -. IndexedDB offline cache and write queue .- P
  E -. same IndexedDB cache .- E
```

### Request flow (document download)

1. Client calls `GET /api/documents/:id/download`.
2. Session validated, `authorize(actor, 'document:read', doc)` evaluated (tenant + share check).
3. Access logged to `AuditLog`.
4. Server returns a 60 s pre-signed URL; browser fetches directly from storage.

## 3. Data model overview (core entities, Prisma)

`User`, `Session`, `Workspace`, `Membership (userId, workspaceId, role)`, `ProfessionalProfile`, `VerificationSubmission`, `ClientRecord (workspaceId, userId?)`, `ConsultationRequest`, `Engagement`, `EngagementEvent`, `Task`, `Note`, `Folder`, `Document`, `DocumentVersion`, `DocumentRequest`, `Share`, `Availability`, `Appointment`, `Message`, `Notification`, `AuditLog`, `ConsentRecord`, `ServiceCatalogItem`, `RateLimitBucket`, `SyncOperation`.

Conventions: UUID keys, `createdAt/updatedAt`, soft delete for client-facing records, `workspaceId` on every tenant-owned table, no PII in logs.

## 4. Client-specific architecture notes

**PWA**
- Service worker caches only the empty offline page and build files (Phase 10); API responses for authenticated data are cached **only** in IndexedDB under the user's key, never in the HTTP cache (`Cache-Control: no-store` on private APIs).
- Write queue: `{opId (uuid), type, payload, baseVersion, createdAt}`; server is idempotent on `opId`.
- Logout and session expiry wipe local stores.

**Electron**
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity` on, strict CSP, `setWindowOpenHandler` denies, navigation restricted to the app origin, external links open in the default browser.
- Preload exposes a tiny whitelisted API via `contextBridge` (open file dialog, save file, notifications, app version). IPC handlers validate sender and arguments.
- No production secrets in the app; it holds only the public base URL. Session cookies are stored by Chromium in the user profile.
- Builds are **code-signed**, auto-update uses signed releases over HTTPS; update server is a GitHub Releases or S3 bucket (decision pending).
- Offline: shows cached read-only data and a clear "offline" banner.

## 5. Security architecture

| Area | Control |
|---|---|
| Passwords | Argon2id, per-user salt, breach-list check, lockout/backoff |
| Sessions | Random 256-bit ID, stored hashed in DB, rotation on login/privilege change, idle (30 min web / 8 h desktop) and absolute (30 days) expiry, revocation |
| CSRF | SameSite=Lax cookies + origin check + CSRF token on state-changing requests |
| AuthZ | Central policy function; deny by default; tested with a role-by-resource matrix test suite |
| Tenant isolation | `workspaceId` guard in DAL + PostgreSQL RLS; automated cross-tenant tests in CI |
| Input | Zod on every route; output encoding by React; no raw SQL concatenation |
| Files | Type allow-list and magic-byte check, size cap, AV scan, random object keys, private bucket, SSE encryption, signed URLs ≤ 2 min, `Content-Disposition: attachment` |
| Rate limits | Per-IP and per-account on auth, consultation requests, uploads, search |
| Audit | Append-only `AuditLog`; admin actions and document access always logged |
| Headers | CSP, HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy |
| Secrets | Server-only env vars, secret manager in prod; frontend only receives `NEXT_PUBLIC_*` values that are non-sensitive |
| Backups | Daily snapshot + PITR (7 to 30 days), bucket versioning, quarterly restore drill |
| Dependencies | Lockfile, `npm audit` + Dependabot in CI |
| Privacy | Consent log, export and delete workflows, PII minimisation in logs |

## 6. Technical risk assessment

Likelihood (L) and impact (I): 1 low to 5 high.

| # | Risk | L | I | Mitigation |
|---|---|:-:|:-:|---|
| R1 | **Cross-tenant data leak** (missed tenant filter) | 3 | 5 | Mandatory DAL, Postgres RLS, automated cross-tenant tests, code review checklist |
| R2 | **Regulatory non-compliance for advocate/CA advertising** | 4 | 5 | Legal opinion pre-launch; per-profession profile and promotion rules in data model |
| R3 | Sensitive document breach or leaked signed URL | 2 | 5 | Short expiry, private bucket, access logs, AV scan, encryption |
| R4 | Marketplace cold start (no supply or demand) | 4 | 4 | Workspace-first adoption, city-by-city seeding, SEO content |
| R5 | Offline sync conflicts / data loss | 3 | 3 | Idempotent ops, versioning, conflict flags, restrict offline scope in MVP |
| R6 | Electron security misconfiguration (RCE via renderer) | 2 | 5 | Context isolation, sandbox, CSP, navigation lock, security checklist, penetration test |
| R7 | Windows SmartScreen / unsigned installer distrust | 4 | 3 | Buy code-signing certificate early (OV/EV), build signed in CI |
| R8 | Scope creep from 10 modules | 5 | 4 | Strict MVP cut, phase gates, "future" list is not negotiable mid-phase |
| R9 | JavaScript-only codebase accumulates type bugs | 3 | 3 | Zod at boundaries, JSDoc + `checkJs`, tests; consider TS |
| R10 | Next.js server-only hosting cost/limits for big uploads and cron | 3 | 2 | Direct-to-storage uploads, external scheduler for jobs |
| R11 | Email/SMS deliverability harms reminders | 3 | 3 | Authenticated domain (SPF/DKIM/DMARC), provider with reputation, in-app fallback |
| R12 | Vendor lock-in (host, DB, storage) | 2 | 2 | S3-compatible API, standard Postgres, containerised app |
| R13 | Fake professionals pass verification | 3 | 4 | Manual registry check, document review, re-verification yearly, report button |
| R14 | PWA limitations (iOS push, storage eviction) | 3 | 2 | Treat offline cache as disposable; email fallback |
| R15 | Data-protection breach notification duty | 2 | 4 | Incident runbook, logging, 72 h process |
| R16 | Single-developer/AI-generated code quality | 3 | 4 | Test suite, linting, security review before each phase gate |

## 7. Open decisions (need your answer before Phase 1)

1. **Target country** (assumed India).
2. **JavaScript vs TypeScript** (brief says JS; TS recommended).
3. **Hosting provider** and monthly budget.
4. **Brand name and domain.**
5. **Marketplace payments in MVP?** Recommendation: no.
6. **Do advocates appear in the public directory in MVP?** Pending legal view.
