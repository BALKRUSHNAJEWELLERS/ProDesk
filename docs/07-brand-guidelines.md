# Brand Guidelines (placeholder identity)

> **"ProDesk" and this logo are working placeholders, not a registered brand.** No trademark search has been done. Before launch: choose a final name, run a trademark/domain check, then replace the assets listed at the end. The name lives in one file (`src/config/site.js`).

## Logo concept
A rounded square (a "desk" or card) containing a bold **P** whose bowl closes like a document tab, with a light-blue **check mark** at its base: *a professional who is verified and gets things done.*

| Asset | File |
|---|---|
| Mark | `public/brand/logo-mark.svg` |
| Horizontal lockup | `public/brand/logo-horizontal.svg` |
| Favicon | `src/app/icon.svg`, `src/app/apple-icon.png` |
| App icon (PWA/Electron) | `public/icons/app-icon.svg`, `icon-192.png`, `icon-512.png` (full-bleed navy, content inside the 80% maskable safe zone) |

Rules: clear space = half the mark's height on all sides; minimum mark size 16 px; use on white, sky-50 or navy-900 only; never stretch, recolour, outline or add effects.

## Colour
| Token | Hex | Use |
|---|---|---|
| navy-900 | `#0b1f4b` | Sidebar, headings, hero, primary text on light |
| navy-950 | `#071433` | Deep backgrounds, desktop title bar |
| royal-600 | `#1f4fd8` | Primary actions, links, active nav |
| royal-700 | `#1a43b8` | Hover/pressed |
| sky-100 / 50 | `#e8f0fe` / `#f3f7fe` | Page background, hover, selected |
| sky-300 | `#b3cdfa` | Accents on navy, borders on tinted areas |
| ink-900 / 700 / 500 | `#111827` / `#374151` / `#6b7280` | Body / secondary / muted text |
| ink-200 / 100 | `#e5e7eb` / `#f3f4f6` | Borders / subtle fills |
| ok / warn / danger | `#0f7a4d` / `#b45309` / `#b42318` | Status only, never decoration |

Contrast: body text on white/sky-50 and white on navy/royal all exceed WCAG AA (4.5:1). `ink-500` is for secondary text of 14 px and larger only.

## Typography
- **Display:** Fraunces (serif) for page titles and hero. Conveys established trust.
- **UI/body:** Inter. Sizes: 12 (meta), 14 (UI default), 16 (body), 20/24 (section), 36 to 60 (hero). Line height 1.5 body, 1.15 display.
- Numbers in tables use tabular figures where possible.

## Layout, shape, motion
8 px grid. Cards: 14 px radius, 1 px `ink-200` border, soft navy shadow. Buttons/inputs 8 px radius, heights 32/40/48. One icon family (Lucide, 16 px in UI, 24 px in feature cards, 1.5 to 2 px stroke). Motion: 150 to 250 ms ease-out, `rise` on page content only, respects `prefers-reduced-motion`.

## Voice
Plain, calm, precise. Say "verified" only for professionals an admin has approved. No guarantees of outcomes, no "best", no ranking claims (advertising rules for advocates and CAs, see PRD section 10).

## Do / Don't
- Do lead dashboards with what is due, not vanity metrics.
- Do show empty states that explain the next step.
- Don't use red for anything but danger, or blue for non-interactive text.
- Don't show sample data as real: every prototype screen carries a "Sample data" note.

## Replacing the placeholder identity
Edit `src/config/site.js`; replace the files in the table above; regenerate PNGs with the snippet in `docs/08-ux-and-desktop-plan.md`; update `Logo.js` text.
