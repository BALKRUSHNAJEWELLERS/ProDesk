# Development Roadmap

Durations assume one experienced full-stack developer working with an AI assistant; halve for a team of two, add 30% for part-time. Each phase ends with a **gate**: tests green, security checklist passed, demo accepted. No phase starts before the previous gate.

| Phase | Name | Weeks | Deliverables | Gate |
|---|---|:-:|---|---|
| 0 | Planning (this folder) | 1 | PRD, matrices, journeys, architecture, risks, roadmap | You approve plan and answer open decisions |
| 1 | Foundation | 2 | Repo, Next.js + Tailwind + Prisma + Postgres, design system (tokens, components, layout shell), CI, env handling, lint/test setup | App boots locally and in CI; design system page reviewed |
| 2 | Auth, RBAC, tenancy | 3 | Registration, login, email verify, reset, sessions, 2FA (pros), roles, workspace/membership, policy layer, DAL tenant guard, RLS, rate limiting, audit log | Cross-tenant and role-matrix automated tests pass |
| 3 | Public website | 2 | Landing, services, directory, profile pages, SEO, legal pages, contact | Lighthouse targets, content approved |
| 4 | Professional portal and office management | 4 | Onboarding, verification submission, services, client records, invites, engagements, tasks, notes, calendar | End-to-end professional journey J2 demo |
| 5 | Documents and client portal | 3 | Private storage, signed URLs, folders, versions, requests, AV scan, access log, client dashboard, messages, consultation flow | Journey J1 and J3 demo; document security tests pass |
| 6 | Appointments and notifications | 2 | Availability, booking, reminders, email notifications, in-app notifications | Reminder job reliability test |
| 7 | Admin portal | 2 | Verification queue, user management, audit viewer, metrics | Journey J4 demo |
| 8 | PWA | 2 | Manifest, service worker, IndexedDB cache, write queue, sync, install UX | Offline scenario J5 passes on Chrome/Android, Edge |
| 9 | Electron desktop | 3 | Secure shell, preload bridge, NSIS installer, signing, auto-update, native file dialogs | Installer tested on clean Windows 10 and 11; Electron security checklist |
| 10 | Hardening and launch | 3 | Penetration test/self-audit, load test, backup restore drill, DPDP workflows, monitoring, runbooks, beta with 20 to 50 professionals | Zero critical findings; restore drill succeeded |

**Total to launch:** ~27 weeks sequential. Phases 3 and 4 can overlap, and phases 8 and 9 can overlap with 7 if two people work in parallel, bringing it to roughly 20 weeks.

## Post-MVP backlog (priority order)

1. Invoicing and online payments (GST invoices, Razorpay).
2. Compliance calendar templates (GST, ITR, ROC) with auto-generated recurring tasks.
3. Reviews and ratings (profession-rule dependent).
4. Calendar sync, WhatsApp notifications.
5. E-signature.
6. AI assistance (document classification, draft summaries).
7. Reports and exports, accounting software integrations.
8. Multi-language UI.

## Next steps (2026-12-26)

Built and tested: everything in the table except two-step sign-in and row-level security (phase 2), legal texts (phase 3), invitations of unregistered people (phase 4) and self-service for data rights (phase 10).

Before opening to the public, in this order:

1. **Owner**: final name and address (they are fixed inside the Windows program), legal texts by a lawyer, an opinion on the advertising rules for CAs and advocates.
2. **Owner**: accounts for server, two storage buckets, email and a code-signing certificate. See [11-deployment.md](11-deployment.md).
3. **Two-step sign-in** for administrators and professionals.
4. Deploy, `npm run launch:check`, one restore drill on the real server, tests on real phones.
5. An independent penetration test.
6. A trial with 20 to 50 professionals before advertising.
