/* Single source of truth for the project catalog.
 * Shared by /index.html (featured grid) and /projects/index.html (directory).
 */
(function () {
  window.TAE_PROJECTS = [
    {
      slug: "format-lab",
      name: "Format Lab",
      category: "Dev Tools",
      status: "live",
      featured: true,
      href: "/projects/format-lab/",
      description: "Prettify, minify, convert JSON/CSV/Markdown tables, encode UTF-8 codecs, and transform text locally.",
      tags: ["json", "csv", "encode"]
    },
    {
      slug: "url-cleaner",
      name: "URL Cleaner",
      category: "Privacy & Web",
      status: "live",
      featured: true,
      href: "/projects/url-cleaner/",
      description: "Strip tracking query params, unwrap safe redirects, restore needed params, and batch-clean links locally.",
      tags: ["privacy", "utm", "links"]
    },
    {
      slug: "unit-price",
      name: "Unit Price",
      category: "Calculators",
      status: "live",
      featured: true,
      href: "/projects/unit-price/",
      description: "Compare sizes & multi-packs across weight, volume, and count units with saved target benchmark prices.",
      tags: ["math", "shopping", "compare"]
    },
    {
      slug: "converter",
      name: "File Converter",
      category: "Media & Files",
      status: "live",
      featured: true,
      href: "/projects/converter/",
      description: "On-device browser file conversion built automatically from p2r3/convert (convert.to.it) with isolated cross-origin headers.",
      tags: ["files", "wasm", "offline"],
      creditText: "Powered by p2r3/convert (PortalRunner & contributors, GPL-2.0-or-later).",
      creditUrl: "https://github.com/p2r3/convert"
    },
    {
      slug: "bill-splitter",
      name: "Bill Splitter",
      category: "Calculators",
      status: "live",
      featured: false,
      href: "/projects/bill-splitter/",
      description: "Split itemized checks with custom subsets, weighted shares, tax/tip rules, and penny-perfect settlements.",
      tags: ["math", "money", "group"]
    },
    {
      slug: "scratchpad",
      name: "Scratchpad",
      category: "Text & Writing",
      status: "live",
      featured: false,
      href: "/projects/scratchpad/",
      description: "Multi-tab notepad and code editor with safe Markdown preview, syntax highlighting, find/replace, and JSON backup.",
      tags: ["notes", "markdown", "code"]
    },
    {
      slug: "diff",
      name: "Diff Checker",
      category: "Dev Tools",
      status: "live",
      featured: false,
      href: "/projects/diff/",
      description: "Real line-level diffing with inline word highlights, side-by-side or unified views, and patch download.",
      tags: ["compare", "text", "patch"]
    },
    {
      slug: "timezones",
      name: "Timezones",
      category: "Everyday",
      status: "live",
      featured: false,
      href: "/projects/timezones/",
      description: "DST-accurate world clock and 24-hour overlap scrubber using native Intl.DateTimeFormat across cities.",
      tags: ["time", "dst", "schedule"]
    },
    {
      slug: "color-lab",
      name: "Color Lab",
      category: "Design",
      status: "live",
      featured: false,
      href: "/projects/color-lab/",
      description: "Gradient builder, exact WCAG 2.1 contrast checker, palette generator, and CSS theme token exporter.",
      tags: ["css", "wcag", "palette"]
    }
  ];
})();
