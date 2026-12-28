# Feature Matrix and Permission Matrix

Legend: **M** = MVP, **P2** = phase 2 (post-MVP), **F** = future, **–** = not applicable.

## 1. Feature matrix

| Feature | Web | PWA | Desktop | Phase | Notes |
|---|:-:|:-:|:-:|:-:|---|
| **Public website** | | | | | |
| Marketing pages, services catalogue | ✔ | – | – | M | SSR, SEO |
| Professional directory + search/filter | ✔ | ✔ | ✔ | M | City, profession, service, price band |
| Professional public profile | ✔ | ✔ | ✔ | M | Only approved professionals |
| Guides / blog | ✔ | – | – | P2 | SEO engine |
| **Accounts** | | | | | |
| Register / login / logout | ✔ | ✔ | ✔ | M | |
| Email verification, password reset | ✔ | ✔ | ✔ | M | |
| TOTP 2FA | ✔ | ✔ | ✔ | M (pros), P2 (clients) | |
| Session/device management | ✔ | ✔ | ✔ | P2 | |
| **Client portal** | | | | | |
| Dashboard (engagements, due items) | ✔ | ✔ | ✔ | M | |
| Request consultation | ✔ | ✔ | ✔ | M | |
| Upload / view shared documents | ✔ | ✔ | ✔ | M | |
| Fulfil document requests | ✔ | ✔ | ✔ | M | |
| Track engagement progress | ✔ | ✔ | ✔ | M | |
| Messages per engagement | ✔ | ✔ | ✔ | M | Simple threads, email notify |
| Book/reschedule appointment | ✔ | ✔ | ✔ | M | |
| Pay invoices | ✔ | ✔ | ✔ | P2 | |
| Reviews / ratings | ✔ | ✔ | ✔ | P2 | Subject to profession rules |
| **Professional portal / office management** | | | | | |
| Profile + verification submission | ✔ | ✔ | ✔ | M | |
| Leads inbox (accept/decline) | ✔ | ✔ | ✔ | M | |
| Services & pricing catalogue | ✔ | ✔ | ✔ | M | |
| Client records (CRUD, tags, contacts) | ✔ | ✔ | ✔ | M | |
| Invite existing client (off-marketplace) | ✔ | ✔ | ✔ | M | Key adoption feature |
| Engagements/cases with status pipeline | ✔ | ✔ | ✔ | M | |
| Tasks, assignees, due dates, priority | ✔ | ✔ | ✔ | M | |
| Deadline calendar | ✔ | ✔ | ✔ | M | |
| Recurring compliance templates (GST, ITR, ROC…) | ✔ | ✔ | ✔ | P2 | MVP ships a few seed templates |
| Staff members & workspace roles | ✔ | ✔ | ✔ | M | Owner / Staff |
| Internal notes (not visible to client) | ✔ | ✔ | ✔ | M | |
| Time & fee tracking | ✔ | – | ✔ | P2 | |
| Invoicing (GST) | ✔ | ✔ | ✔ | P2 | |
| Reports/export (CSV) | ✔ | – | ✔ | P2 | |
| **Document management** | | | | | |
| Private upload (size/type limits, AV scan) | ✔ | ✔ | ✔ | M | |
| Folders per client/engagement | ✔ | ✔ | ✔ | M | |
| Versioning | ✔ | ✔ | ✔ | M | |
| Document request with due date + reminders | ✔ | ✔ | ✔ | M | |
| Short-lived signed download URLs | ✔ | ✔ | ✔ | M | |
| Access / download log | ✔ | – | ✔ | M | |
| Native drag-drop from Explorer, open in default app | – | – | ✔ | M | Desktop only |
| E-signature | ✔ | ✔ | ✔ | F | |
| **Appointments** | | | | | |
| Weekly availability, slots | ✔ | ✔ | ✔ | M | |
| Booking, cancel, reschedule | ✔ | ✔ | ✔ | M | |
| Email reminders | ✔ | ✔ | ✔ | M | |
| Google/Outlook calendar sync | ✔ | – | – | P2 | |
| Video meeting integration | ✔ | – | – | F | MVP: free-text meeting link |
| **Admin portal** | | | | | |
| Verification queue (approve/reject/request info) | ✔ | – | – | M | |
| User & workspace management, suspend | ✔ | – | – | M | |
| Audit log viewer | ✔ | – | – | M | |
| Platform metrics | ✔ | – | – | M (basic) | |
| Content/CMS, feature flags | ✔ | – | – | P2 | |
| Dispute handling | ✔ | – | – | P2 | |
| **PWA specifics** | | | | | |
| Manifest + install prompt | – | ✔ | – | M | |
| Service worker app-shell cache | – | ✔ | – | M | |
| IndexedDB offline read cache | – | ✔ | – | M | Lists only, encrypted; no files, messages or notes |
| Offline write queue + sync | – | ✔ | – | M | Tasks, checklists, notes, uploads; conflicts are shown to the person |
| Web push | – | ✔ | – | P2 | iOS limits apply |
| **Desktop specifics** | | | | | |
| NSIS EXE installer (Electron Builder) | – | – | ✔ | M | |
| Auto-update | – | – | ✔ | M | Signed builds |
| Local notifications, tray | – | – | ✔ | P2 | |
| Offline cache (same IndexedDB) | – | – | ✔ | M | |
| Code signing certificate | – | – | ✔ | M | Needed to avoid SmartScreen warnings |
| **Platform / security** | | | | | |
| Server-side RBAC + tenant isolation | ✔ | ✔ | ✔ | M | |
| Rate limiting | ✔ | ✔ | ✔ | M | |
| Audit logs | ✔ | ✔ | ✔ | M | |
| Backups + restore tests | – | – | – | M | |
| DPDP: consent log, export, deletion | ✔ | ✔ | ✔ | M (basic) | |

## 2. Permission matrix

### 2.1 Actors

- **Client**: own account only.
- **Pro Owner**: owner of a workspace (any of the 6 professional types).
- **Pro Staff**: member of a workspace; sees only what the owner grants (default: assigned clients/tasks).
- **Super Admin**: platform operator.
- **Anonymous**: not logged in.

Scope notation: **own** = own records; **ws** = within own workspace; **assigned** = only records assigned to the user; **shared** = only records explicitly shared with the actor; **all** = platform-wide.

### 2.2 Matrix

| Resource / action | Anonymous | Client | Pro Staff | Pro Owner | Super Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| View public pages | ✔ | ✔ | ✔ | ✔ | ✔ |
| View approved professional profile | ✔ | ✔ | ✔ | ✔ | ✔ |
| View unapproved/pending profile | – | – | – | own | all |
| Edit own account/profile | – | own | own | own + workspace profile | all (audited) |
| Submit verification docs | – | – | – | own | – |
| Approve/reject verification | – | – | – | – | ✔ |
| Create consultation request | – | ✔ | – | – | – |
| View/accept consultation requests | – | own | assigned | ws | all (read) |
| Create client record | – | – | ✔ ws | ✔ ws | – |
| View client record | – | own record (client-visible fields only) | assigned | ws | read, audited, break-glass |
| Edit client record | – | contact details only | assigned | ws | – |
| Delete/archive client record | – | – | – | ✔ ws | ✔ (audited) |
| Create engagement | – | – | ✔ assigned | ✔ ws | – |
| View engagement status | – | own | assigned | ws | read |
| Create/edit/complete task | – | – | assigned | ws | – |
| View tasks | – | tasks flagged client-visible | assigned | ws | – |
| Internal notes | – | **never** | assigned | ws | – |
| Upload document | – | to own engagement/requests | ✔ assigned | ✔ ws | – |
| Download document | – | own + shared | assigned | ws | – (no content access by default) |
| Share/unshare document with client | – | – | ✔ assigned | ✔ ws | – |
| Request document from client | – | – | ✔ assigned | ✔ ws | – |
| Delete document | – | own uploads (while unshared/unlocked) | – | ✔ ws | audited |
| View document access log | – | own docs | – | ws | all |
| Manage availability | – | – | own | ws | – |
| Book appointment | – | ✔ own | ✔ for assigned clients | ✔ ws | – |
| Invite/remove staff | – | – | – | ✔ | ✔ |
| Manage workspace billing | – | – | – | ✔ | ✔ |
| View audit log | – | own security events | – | ws | ✔ all |
| Suspend user/workspace | – | – | – | – | ✔ |
| Platform configuration | – | – | – | – | ✔ |

### 2.3 Enforcement rules (non-negotiable)

1. **Server-side only.** UI hiding is cosmetic; every API handler calls a central `authorize(actor, action, resource)` policy function.
2. **Tenant scoping by construction.** Every workspace-owned table has `workspaceId`; every query goes through a data-access layer that requires and injects the tenant filter. PostgreSQL row-level security is added as defense in depth.
3. **Client isolation.** A client may only read rows reachable through their own `clientId` link plus explicit `Share` records.
4. **Super Admin does not browse documents by default.** Content access requires a logged "break-glass" reason; metadata access is allowed for moderation.
5. **Every deny and every sensitive allow is audit-logged** (who, what, resource, IP, user agent, timestamp, outcome).
6. **A user in multiple contexts** (e.g., a CA who is also a client of another firm) holds separate memberships; permissions are evaluated per membership, never merged.
