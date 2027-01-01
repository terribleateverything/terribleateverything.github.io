# terribleateverything.github.io — Project Plan

Single-domain personal hub and browser-only utility toolbox hosted on GitHub Pages with zero build step (plain HTML, CSS, and vanilla JS). Because everything lives under `terribleateverything.github.io`, `localStorage` is shared across the homepage and every `/projects/*` page.

## Phases

### Phase 1 — Foundation (Current)
- `/index.html`: Minimal personal hub featuring `"kid who likes to code but doesn't know how"`, a playful typing/deleting status line, GitHub link, and featured project cards.
- `/shared/`:
  - `theme-boot.js` — synchronous `<head>` theme/FX bootstrapper (prevents FOUC).
  - `tokens.css` — semantic CSS custom properties for `nebula` (default), `daylight`, `midnight`, and `ember`.
  - `base.css` — reset, typography, focus rings, reduced-motion defaults, layout container.
  - `components.css` — frosted nav, theme popover, FX toggle, breadcrumbs, project cards, filters, buttons, footer.
  - `bg-canvas.js` — CSS nebula backdrop + throttled DPR-capped starfield canvas (FX toggle & `prefers-reduced-motion` aware).
  - `site-shell.js` — drop-in shell mounted via `<body data-*>` attributes; exposes `window.TAE`.
  - `projects-data.js` — single source of truth for the project catalog.
- `/projects/index.html`: Filterable directory with search, category chips, `localStorage`-pinned favorites, and a `"Show planned"` toggle.

### Phase 2 & 3 — Individual Utility Apps (All 8 Live)
Each tool lives in its own self-contained subfolder under `/projects/<slug>/` using plain HTML/CSS/JS and reusing `/shared/*`:
1. `/projects/unit-price/` — Unit Price Showdown (**Live**)
2. `/projects/bill-splitter/` — Group Bill & Receipt Splitter (**Live**)
3. `/projects/url-cleaner/` — URL Cleaner & Batch Stripper (**Live**)
4. `/projects/scratchpad/` — Scratchpad (**Live**)
5. `/projects/diff/` — Diff Checker (**Live**)
6. `/projects/format-lab/` — Format Lab (**Live**)
7. `/projects/timezones/` — Timezones (**Live**)
8. `/projects/color-lab/` — Color Lab (**Live**)

### Phase 4 — File Converter Integration (**Configured**)
- `/projects/converter/` is built automatically by [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) from [`p2r3/convert`](https://github.com/p2r3/convert) (**GPL-2.0-or-later**, PortalRunner & contributors).
- No upstream source/WASM is vendored into this repo; `/projects/converter/index.html` acts as a local fallback page and is replaced during deployment.
- `/converter-overlay/overlay.css` and `/converter-overlay/overlay.js` provide CSP-safe theme syncing (`data-tae-theme`/`data-tae-fx`), compact Hub/Projects nav, and GPL-2.0-or-later attribution (`./LICENSE`).
- **Critical**: Upstream's `mini-coi.js` service worker stays strictly scoped to `/projects/converter/` (enforced by the workflow sanity check).
