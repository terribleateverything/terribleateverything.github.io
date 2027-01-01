# AGENTS.md — Repository Conventions

Follow these conventions when adding pages, tools, or features to `terribleateverything.github.io`:

## Stack & Constraints
- **Plain HTML, CSS, and vanilla JS** with zero build step (except the future isolated `/projects/converter/` build workflow).
- Keep all asset links **root-relative** (`/shared/...`, `/projects/...`) so paths work cleanly across nested folders and on GitHub Pages.
- Respect `prefers-reduced-motion: reduce` and the manual FX toggle on every animation.
- Keep layouts mobile-friendly (no horizontal overflow at 390px width; interactive targets ≥40–44px on touch).

## Shared `localStorage` Keys
Always use the `tae_` prefix and wrap reads/writes in `try/catch`:
- `tae_theme`: `"nebula"` | `"daylight"` | `"midnight"` | `"ember"` (default: `"nebula"`)
- `tae_fx`: `"on"` | `"off"` (default: `"off"` if `prefers-reduced-motion: reduce`, else `"on"`)
- `tae_pinned_projects`: JSON array of slug strings (default: `[]`)
- `tae_show_planned`: `"true"` | `"false"` (default: `"true"`)

## Adding a New Tool (`/projects/<slug>/`)
1. Include in `<head>` (in this order):
   - `<script src="/shared/theme-boot.js"></script>` (prevents flash of wrong theme)
   - `<link rel="stylesheet" href="/shared/tokens.css">`
   - `<link rel="stylesheet" href="/shared/base.css">`
   - `<link rel="stylesheet" href="/shared/components.css">`
2. Configure `<body>` attributes so `site-shell.js` mounts nav, breadcrumbs, footer, and background automatically:
   ```html
   <body data-page="tool" data-title="Tool Name" data-crumb="Tool Name" data-parent="Projects" data-parent-href="/projects/">
   ```
3. Load `<script src="/shared/bg-canvas.js" defer></script>` and `<script src="/shared/site-shell.js" defer></script>` before tool-specific scripts.
4. Style exclusively with CSS custom properties from `/shared/tokens.css` (`--bg-*`, `--surface*`, `--text-*`, `--border*`, `--accent*`, `--radius-*`, `--font-*`). Never hard-code theme colors for surfaces or text.
5. Subscribe to live theme/FX changes via `window.TAE.onChange(({ theme, fx }) => { ... })` when needed.
6. Update the tool's entry in `/shared/projects-data.js` (`status: "live"`, `href: "/projects/<slug>/"`).

## Converter Isolation (`/projects/converter/`)
- Upstream: `p2r3/convert` ([convert.to.it](https://convert.to.it), PortalRunner & contributors, **GPL-2.0-or-later**) — never vendor upstream source or `dist/` into this repo.
- Built automatically by `.github/workflows/deploy-pages.yml` using `CONVERT_REF` (default `"master"`), Vite `base: "/projects/converter/"`, and `bun run cache:build`.
- Overlay files live in `/converter-overlay/overlay.css` and `/converter-overlay/overlay.js` (external CSP-safe files only; no inline scripts, no external CDN fonts/requests).
- Use `data-tae-theme` / `data-tae-fx` on `<html>` inside the overlay so upstream's `ThemeStore.ts` (`data-theme`) never clobbers the 4 site presets.
- **`mini-coi.js` (and any `coi.js`) MUST stay scoped strictly to `/projects/converter/`** — never copy or register it at `/` or `/projects/`.
