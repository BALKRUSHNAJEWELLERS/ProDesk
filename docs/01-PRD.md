# Product Requirements Document (PRD)

**Product working name:** ProDesk (placeholder, rename freely)
**Status:** Phase 0 draft v1.0, for approval before any implementation
**Platform:** Public website + PWA + Windows desktop app, one shared cloud backend

> **Assumption to confirm:** The roles (CA, advocate, company secretary, tax consultant) and the user's institution suggest an **India-first** launch. Regulatory items below (ICAI, Bar Council, DPDP Act, GST, Razorpay) assume India. If the target market differs, sections 9 and 10 change; the rest does not.

---

## 1. Product purpose

A two-sided platform:

1. **Marketplace side:** entrepreneurs and existing businesses find, evaluate and engage verified professionals (CA, accountant, advocate, tax consultant, company secretary, business advisor).
2. **Workspace side:** professionals get office-management software (clients, documents, tasks, services, appointments, deadlines) that they use daily, even for clients who never came through the marketplace.

**Strategic logic:** the workspace is the retention engine, the marketplace is the acquisition engine. Professionals adopt it because it saves them work; clients arrive because professionals are there; clients' presence makes the workspace more valuable (document sharing, status tracking). This is a classic "single-player tool, then network" model.

## 2. Target audience

| Segment | Who | Core need |
|---|---|---|
| Founders | First-time entrepreneurs | Know what to do (registration, GST, compliance) and who can do it, at a clear price |
| Existing SMEs | Owners of running businesses | Recurring compliance (GST, ITR, ROC, audit), one place for documents and deadlines |
| Solo / small-firm professionals | CAs, accountants, advocates, CS, tax consultants with 1 to 15 staff | Replace WhatsApp + Excel + email + paper; never miss a deadline; collect documents without chasing |
| Platform operator | Super Admin | Verify professionals, handle disputes, monitor health |

## 3. Problems solved

**For clients**
- Hard to find a trustworthy, *verified* professional; no way to compare scope and price.
- Documents scattered across WhatsApp and email; no visibility into progress.
- Missed deadlines because nobody reminds them.

**For professionals**
- Chasing clients for documents is the largest time sink.
- Deadlines tracked in spreadsheets; penalties when missed.
- Client records, files and communication split across tools.
- Hard to get new clients without a marketplace presence.

## 4. User roles

| Role | Description |
|---|---|
| Client | Entrepreneur or business. Sees only own data and records explicitly shared with them. |
| Chartered Accountant | Professional, profession-specific templates (audit, GST, ITR, ROC) |
| Accountant | Professional (bookkeeping, payroll, GST filing) |
| Advocate / Lawyer | Professional (matters, hearing dates, drafts) |
| Tax Consultant | Professional (ITR, GST, notices) |
| Company Secretary | Professional (incorporation, ROC, board compliance) |
| Other Professional | Business advisor, consultant, valuer, etc. Generic templates |
| Super Admin | Platform operator. Verification, moderation, configuration. |

**Design decision (addition to your list):** professionals work inside a **Workspace** (a firm). Each workspace has an **Owner** and optional **Staff** members. Without this, any real CA office (partner + articled assistants + staff) cannot use the product. The 6 professional roles differ in *profession type and templates*, not in the permission model. See the permission matrix.

## 5. Modules

| # | Module | Summary |
|---|---|---|
| 1 | Public website | SEO-friendly marketing pages, service catalogue, professional directory and profiles, blog/guides, pricing, contact |
| 2 | Client portal | Register, post a need, browse professionals, request consultation, share documents, track progress, pay, message |
| 3 | Professional portal | Public profile, verification, leads inbox, services and pricing, availability, reviews |
| 4 | Office management | Client records, engagements/cases, tasks, deadline calendar, recurring compliance templates, staff, notes, time/fee tracking |
| 5 | Document management | Private storage, folders per client, versions, document requests, expiring signed URLs, access log |
| 6 | Appointment system | Availability, booking, reminders, video-link field, reschedule/cancel, calendar view |
| 7 | Admin portal | Verification queue, user/professional management, audit log viewer, content, reports, feature flags |
| 8 | PWA | Installable, mobile-first client and professional experience, offline reads, queued writes, push (where supported) |
| 9 | Electron desktop | Windows EXE installer; same UI as web; native file drag-and-drop, local notifications, offline cache, auto-update |
| 10 | Cloud infrastructure | Hosting, PostgreSQL, private object storage, email/SMS, backups, monitoring, CI/CD |

## 6. Business model

**Primary: professional subscription (SaaS).**

| Plan | For | Indicative price (INR/month) | Contents |
|---|---|---|---|
| Free / Listed | New professionals | 0 | Verified profile, receive leads (capped), 5 active clients, 1 GB |
| Practice | Solo professional | 999 to 1,499 | Unlimited clients, 20 GB, tasks, appointments, reminders |
| Firm | 2 to 15 staff | 3,999 to 6,999 | Staff seats, roles, compliance templates, 200 GB, reports |
| Enterprise | Large firms | Custom | SSO, SLA, data export, custom storage |

**Secondary revenue**
- **Lead/engagement fee:** small commission or fixed fee only on engagements *originated through the marketplace* (not on existing clients brought into the workspace; that would kill adoption).
- **Featured placement** in directory (clearly labelled as promoted).
- **Client-side premium** (later): compliance calendar for businesses, document vault with extra storage.

**Unit-economics guardrails (to validate, not claims):** storage and SMS/email are the main variable costs; price storage tiers accordingly. Payment gateway fees are passed through or absorbed explicitly.

**Cold-start strategy:** seed supply first. Recruit ~50 to 100 professionals in one city, give them the workspace free, then drive demand via SEO content on "how to register a company / GST / ITR". Do not launch marketplace payments until supply density exists.

## 7. MVP scope

**Goal of MVP:** one end-to-end loop that proves value on both sides: *Client finds verified professional, requests consultation, shares documents, tracks progress. Professional manages that client, tasks, documents, appointments.*

**In MVP**
1. Public website: home, services, professional directory + profile pages, how-it-works, contact, legal pages.
2. Auth: email + password, email verification, password reset, optional TOTP 2FA for professionals.
3. Roles: Client, Professional (all 6 types as a type field), Super Admin; workspace Owner/Staff.
4. Professional onboarding: profile, verification document upload, admin approval.
5. Marketplace: search/filter, consultation request, accept/decline.
6. Office management: client records, engagements (service instances with status), tasks, due dates, internal notes.
7. Documents: upload, folders, document requests, sharing with client, short-lived signed download URLs, access log.
8. Appointments: availability, booking, reminders by email.
9. Client portal: dashboard, engagement progress, documents, appointments, messages (simple thread per engagement).
10. Admin portal: verification queue, users, audit log, basic metrics.
11. PWA: manifest, service worker, offline read of cached lists, queued writes for tasks/notes.
12. Electron Windows installer: wraps the web app, secure defaults, auto-update.
13. Security baseline: RBAC, tenant isolation, rate limiting, audit logs, backups.

## 8. Future expansion (explicitly NOT in MVP)

Online payments and invoicing (GST invoices), escrow-style milestone payments, e-signature, WhatsApp integration, reviews and ratings, AI document extraction and drafting assistance, government portal integrations (GST/ITR/MCA reminders feeds), bulk compliance calendars, mobile native apps, macOS/Linux desktop, multi-language UI (Hindi, Gujarati and others), multi-region data residency, public API and Zapier, accounting software sync (Tally, Zoho Books), CRM-style pipeline analytics, video consultation built in.

## 9. Competitive positioning

| Category | Examples | Gap we exploit |
|---|---|---|
| Legal/CA marketplaces | Vakilsearch, IndiaFilings, LegalZoom-style, Quick-style directories | Mostly *service-fulfilment* (they own the client), weak tooling for the independent professional |
| Practice management software | Zoho Practice, Clio, Karbon, Tally-adjacent CA tools | Tools only; no client acquisition; client side experience is thin |
| Generic tools | WhatsApp, Excel, Google Drive | Free but fragmented; no deadlines, no audit trail |

**Positioning statement:** *"The practice-management workspace professionals actually use daily, with a trusted marketplace on top, where the professional keeps the client relationship."* Differentiators: verified-professional trust layer, client document-request automation, deadline engine, India-specific compliance templates, desktop app for heavy office use.

> Competitor list is from general knowledge, not fresh research. A short market validation pass (pricing pages, interviews with 10 to 15 CAs) is recommended before pricing is finalised.

## 10. Compliance and legal constraints (shape the design)

- **Advocate advertising:** Bar Council of India rules historically restrict advocates from soliciting or advertising. A directory with ranking, promotion or "get a lawyer" lead gen may be non-compliant for advocates. Likewise ICAI has guidelines on CA advertising. **Action:** obtain legal opinion before launch; the design must allow per-profession profile rules (e.g., informational listing only, no paid promotion, no ratings for advocates).
- **DPDP Act 2023 (India):** consent, purpose limitation, breach notification, data principal rights (access, correction, erasure). Requires a consent log, data export and deletion workflow, privacy notice.
- **Professional confidentiality:** privileged documents; strict access logs; encryption at rest and in transit.
- **Payments:** use a licensed gateway (e.g., Razorpay) rather than holding funds; avoid escrow in MVP.
- **Data residency:** host in India region (e.g., AWS Mumbai) to simplify compliance.
- **Verification:** admin checks membership numbers (ICAI / bar enrolment / ICSI) against public registries manually in MVP.

## 11. Success metrics

- Activation: professional completes profile + first client within 7 days.
- Weekly active professionals; documents uploaded per workspace; tasks completed on time.
- Client side: consultation requests per 100 visitors; request-to-engagement conversion.
- Reliability: uptime 99.9%, p95 page load under 2.5 s, zero cross-tenant incidents.

## 12. Non-functional requirements

- Security: see architecture doc section 5.
- Performance: server-render public pages; dashboards stream; pagination on all lists.
- Accessibility: WCAG 2.1 AA target.
- Backups: daily automated DB backups, point-in-time recovery, 30-day retention, quarterly restore test.
- Observability: structured logs, error tracking, uptime checks.
- Browser support: latest 2 versions of Chrome, Edge, Safari, Firefox; Windows 10+ for desktop.

## 13. Design direction

Navy `#0B1F4B`, royal blue `#1F4FD8`, light blue `#E8F0FE`, white, neutral greys. Professional serif-free sans type (Inter or similar) with a restrained display face for headings. 8 px spacing grid, card-based layout, collapsible sidebar, responsive tables (collapse to cards on mobile), one icon set (Lucide), subtle motion (150 to 250 ms), desktop-first dashboards, mobile-first PWA flows. Avoid stock dashboard-template look: use profession-aware empty states, deadline-centric home screen ("what is due this week") rather than generic KPI tiles.
