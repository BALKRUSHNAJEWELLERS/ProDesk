# UX, Information Architecture and Desktop Plan

## 1. Site map and prototype routes (all built, sample data only)

| Area | Pages (route) |
|---|---|
| Public | Home `/`, About `/about`, Find professionals `/professionals`, Professional profile `/professionals/[slug]`, Categories `/categories`, Services `/services`, Contact `/contact`, FAQs `/faqs`, Privacy `/privacy`, Terms `/terms` |
| Auth | Login `/login`, Register `/register` |
| Client | `/client` overview, `/client/consultations`, `/services`, `/documents`, `/document-requests`, `/notifications`, `/settings` |
| Professional | `/pro` overview, `/pro/clients`, `/services`, `/documents`, `/tasks`, `/appointments`, `/calendar`, `/messages`, `/reports`, `/settings` |
| Admin | `/admin` overview, `/admin/users`, `/professionals`, `/verification`, `/categories`, `/services`, `/bookings`, `/reports`, `/settings` |
| Desktop mock | `/desktop-preview` |
| Reference | `/design-system` |

Privacy and Terms pages are **structure only**; real legal text must come from a lawyer.

## 2. Component inventory (`src/components`)

`ui/`: Button (4 variants, 3 sizes), Card/CardHeader/CardBody, Badge (5 tones), Field/Input/Select/Textarea, DataTable (table to stacked cards under 768 px), ProfessionalCard, Extras (PageHeader, StatCard, EmptyState, Avatar, Progress, Steps, MonthGrid, Tabs, PrototypeNote).
`layout/`: Logo/LogoMark, PublicHeader, PublicFooter, PageIntro, AppShell, SidebarNav.
Nav is data-driven from `src/config/nav.js`; icons are referenced by name (whitelisted in `SidebarNav`).

## 3. Responsive rules

| Breakpoint | Behaviour |
|---|---|
| under 768 px (PWA phone) | Sidebar becomes a bottom bar (first 4 items); tables become stacked cards; two-column layouts collapse; touch targets at least 40 px |
| 768 to 1279 px | Sidebar visible, content single or two columns |
| 1280 px and up | Dashboards use 2-column grids with a side rail (appointments, filters) |

Built in Phase 10: the bottom bar has up to 4 items and a "More" sheet with every other destination.

## 4. Accessibility baseline in the prototypes
Semantic landmarks, labelled form fields, visible focus ring, `aria-current` on nav, `role=img` + label on chart stand-ins, reduced-motion support, AA contrast. A full audit (keyboard walkthrough, screen reader) is a Phase 10 task.

## 5. Desktop software plan

> **Built in Phase 11.** The table is the original plan; `docs/06-decisions.md` (Phase 11) lists what was built and what was not: the custom title bar, command palette, offline lists, status bar and density mode were not.

**Principle:** the desktop app is the same web UI and backend (Electron shell loading the deployed app), but with a *workstation-grade* experience for professionals who live in it all day. It is for the **professional workspace only**; clients use web/PWA.

| Desktop-specific | Plan |
|---|---|
| Window chrome | Custom dark title bar (navy-950) with centered command search; native min/max/close via `titleBarOverlay` |
| Navigation | Narrow sidebar: Dashboard, Clients, Documents, Tasks, Calendar, Settings (Messages, Reports, Services reachable via command palette and Ctrl+number shortcuts) |
| Layout | Master-detail: list on the left, record with tabs on the right (see `/desktop-preview`). Denser rows (32 to 36 px), 14 px type |
| Keyboard | Ctrl+K command palette, Ctrl+N new client/task, Ctrl+F filter, Ctrl+1..6 sections, Esc close panels |
| Files | Native drag-and-drop from Explorer into a client folder, "Open in default app", save-as dialog; through the minimal preload bridge only |
| Offline | Status bar shows online/offline and pending changes; cached read-only lists; queued small writes (see architecture doc) |
| Notifications | Native toast for due tasks and appointments (P2 tray icon) |
| Updates | Signed installer, silent background update with "restart to update" prompt |
| Security | Context isolation on, node integration off, sandbox, navigation locked to app origin |

**Prototype scope:** `/desktop-preview` mocks the chrome, sidebar, client master-detail, drop zone and status bar. Most screens are the `/pro/*` pages with a desktop density mode (CSS class on `<html>` set by the preload).

## 6. Replacing brand PNGs
```powershell
node -e "const s=require('sharp');(async()=>{for(const n of [192,512])await s('public/icons/app-icon.svg',{density:300}).resize(n,n).png().toFile('public/icons/icon-'+n+'.png');await s('src/app/icon.svg',{density:300}).resize(180,180).png().toFile('src/app/apple-icon.png')})()"
```
A Windows `.ico` is generated in Phase 9.
