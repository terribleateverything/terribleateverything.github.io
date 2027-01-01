# terribleateverything.github.io

Personal hub and zero-dependency browser utility toolbox hosted on GitHub Pages. All tools run locally in your browser and share `localStorage` preferences (`tae_theme`, `tae_fx`, pinned projects) across the whole site.

## Included Tools
- **Unit Price Showdown** (`/projects/unit-price/`) — cross-unit & multi-pack price comparator with saved benchmark prices.
- **Group Bill & Receipt Splitter** (`/projects/bill-splitter/`) — itemized splits, custom shares, tax/tip rules, and penny-perfect rounding.
- **URL Cleaner & Batch Stripper** (`/projects/url-cleaner/`) — client-side tracking param stripper and safe redirect unwrapper.
- **Scratchpad** (`/projects/scratchpad/`) — multi-tab notepad and lightweight code editor with safe Markdown preview and JSON backup.
- **Diff Checker** (`/projects/diff/`) — LCS line-level diffing with inline word highlights and unified patch export.
- **Format Lab** (`/projects/format-lab/`) — format/minify, CSV/JSON/Markdown table conversion, UTF-8 codecs, and transforms.
- **Timezones** (`/projects/timezones/`) — DST-accurate world clock and 24-hour overlap scrubber via `Intl.DateTimeFormat`.
- **Color Lab** (`/projects/color-lab/`) — gradient builder, exact WCAG 2.1 contrast checker, palettes, and `/shared/tokens.css` exporter.
- **File Converter** (`/projects/converter/`) — on-device file conversion built automatically from [`p2r3/convert`](https://github.com/p2r3/convert).

## Attribution & License for `/projects/converter/`

The file converter deployed at `/projects/converter/` is **not vendored or committed** in this repository. It is automatically built during GitHub Actions deployment from:

- **Upstream project:** [`p2r3/convert`](https://github.com/p2r3/convert) ([convert.to.it](https://convert.to.it))
- **Author:** PortalRunner & contributors
- **License:** **GPL-2.0-or-later** (upstream `LICENSE` is copied directly into `_site/projects/converter/LICENSE` on every deploy)
- **Changes made by this repo:** Only a lightweight, CSP-safe external theme & navigation overlay (`converter-overlay/overlay.css` and `converter-overlay/overlay.js`) and Vite `base: "/projects/converter/"` path configuration. Upstream's `mini-coi.js` service worker stays strictly scoped to `/projects/converter/`.

Opening `/projects/converter/` directly from local source files shows a clean fallback page explaining this setup.

## GitHub Pages Deployment Setup

Because `/projects/converter/` is assembled dynamically at deploy time, Pages must deploy via **GitHub Actions** (not legacy branch publishing):

1. Open **Settings → Pages** in this repository on GitHub.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Open the **Actions** tab, select **Deploy Site & Converter to GitHub Pages**, and click **Run workflow** (or push to `main`).
4. The workflow also runs on a weekly cron schedule (`0 9 * * 0`, Sundays at 09:00 UTC) to pick up upstream `p2r3/convert` updates.

### Pinning an Upstream Commit

If an upstream update to `p2r3/convert` ever breaks the build, open [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) and change:

```yaml
env:
  CONVERT_REF: "master"
```

to a specific known-good commit SHA (for example, `"4a9d6ac2f589764512f25042449ee9ecbfc14726"`).