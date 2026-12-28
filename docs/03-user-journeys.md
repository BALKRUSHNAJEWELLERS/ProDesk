# User Journeys

Each step lists the **system behaviour** and the **edge cases** that must be designed for.

## J1. Entrepreneur starts a business (Client, marketplace-originated)

| # | User step | System behaviour | Edge cases |
|---|---|---|---|
| 1 | Visits website, reads "Start a Business" | SSR page, CTA to register | Arrives from SEO guide with intent captured as `source` |
| 2 | Registers account | Email + password, email verification, consent captured (terms, privacy, DPDP) | Duplicate email, unverified email, weak password |
| 3 | Selects "Business registration assistance" | Service catalogue entry creates a draft **Need** (service type, city, budget band, free-text) | Abandoned draft is saved |
| 4 | Finds available professionals | Directory filtered to approved professionals offering that service, showing next availability, price band, verification badge | No results: offer to broaden or notify when available |
| 5 | Views professional profiles | Public profile: credentials (verified), services, price, languages, availability | Profile fields subject to per-profession advertising rules |
| 6 | Requests consultation | Creates **ConsultationRequest** (to one or up to 3 professionals); notifies them | Rate limit on requests; duplicate request guard |
| 7 | Selects a professional | Professionals accept; client confirms one; others auto-closed with a courteous notice | Nobody responds in 48 h: reminder, then suggest alternatives |
| 8 | Shares documents | Professional's **DocumentRequest** checklist (PAN, address proof, etc.); client uploads; each file scanned, stored privately | Wrong file type, oversize, upload resumes after network loss (PWA) |
| 9 | Tracks progress | **Engagement** status pipeline (Requested, Documents, In progress, Awaiting client, Completed) plus timeline and messages | Client-visible vs internal task separation |
| 10 | Receives completion updates | Email/in-app/push notification; deliverables shared as documents; engagement closed; (P2) review prompt | Reopen within N days; dispute path to admin |

## J2. Professional (CA) onboarding and daily practice

| # | User step | System behaviour | Edge cases |
|---|---|---|---|
| 1 | Registers as CA | Chooses profession type, creates **Workspace**, becomes Owner | Existing client account: add professional membership |
| 2 | Completes profile | Bio, services, city, languages, fees, availability | Profile stays hidden until approved |
| 3 | Submits verification documents | Membership number, certificate of practice, ID; stored privately | Re-upload on rejection |
| 4 | Receives admin approval | Admin queue: approve / reject with reason / request info; audit-logged; email sent | SLA breach alert at 48 h; suspension later |
| 5 | Creates client records | Manual, CSV import (P2), or **invite existing client** by email/phone | Duplicate PAN/email detection within workspace |
| 6 | Requests documents | Checklist with due date; client notified; automatic reminders | Client has no account yet: secure invite link flow |
| 7 | Assigns tasks | Task with assignee (staff), due date, priority, linked to engagement; client-visible flag | Staff leaves: bulk reassign |
| 8 | Manages appointments | Sets availability; bookings appear on calendar; reminders sent | Time zones, double-booking guard, cancellations |
| 9 | Completes services | Marks engagement complete, shares deliverables, closes | Pending tasks block completion unless overridden |

Daily loop (what the home screen is built around): **Due today / this week, awaiting documents, new leads, today's appointments.**

## J3. Existing business (recurring compliance), Client

1. Invited by their accountant (off-marketplace) via email/WhatsApp link.
2. Sets password, accepts consent, sees only their own engagement(s).
3. Receives recurring document requests (monthly GST data, bank statements).
4. Uploads from phone (PWA) with camera capture.
5. Sees filing status and deadlines; downloads filed returns.

## J4. Super Admin

1. Reviews verification queue, compares membership number with public registry manually, approves.
2. Handles complaint: views engagement metadata (not content), contacts both parties, may suspend with reason.
3. Break-glass content access only with reason, logged, notified to workspace owner where legally allowed.
4. Monitors audit log and platform metrics.

## J5. Offline PWA/Desktop scenario

1. Professional opens app on poor connection; cached task list and calendar render from IndexedDB.
2. Adds a note and completes a task; changes are queued with a client-generated ID and timestamp.
3. Connection returns; queue replays; server validates permissions again.
4. Conflicts: last-writer-wins for simple fields, **flag for review** for notes edited on two devices. **Built in Phase 10:** a task changed by someone else in the meantime is shown to the person, who chooses which version to keep; notes are only added, so they cannot conflict. Uploads can wait on the device too, encrypted, and are deleted once sent (changed from the plan, at the request of the Phase 10 brief). Files already on the server are never readable offline.
5. User logs out: IndexedDB for that user is wiped.
