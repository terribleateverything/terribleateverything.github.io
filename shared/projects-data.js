/* Single source of truth for the project catalog.
 * Shared by /index.html (featured grid) and /projects/index.html (directory).
 */
(function () {
  window.TAE_PROJECTS = [
    {
      slug: "format-lab",
      name: "Format Lab",
      category: "Dev Tools",
      status: "planned",
      featured: false,
      href: "/projects/format-lab/",
      description: "Quick browser-side formatter and validator for JSON, YAML, XML, and messy pasted blobs.",
      tags: ["json", "formatter", "local"]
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
      status: "reserved",
      featured: true,
      href: "/projects/converter/",
      description: "Local-first browser file conversion reserved for a later GitHub Actions auto-sync build.",
      tags: ["files", "wasm", "offline"],
      creditText: "Reserved for p2r3/convert (GPL-2.0-or-later) with isolated coi.js.",
      creditUrl: "https://github.com/p2r3/convert"
    },
    {
      slug: "bill-splitter",
      name: "Bill Splitter",
      category: "Calculators",
      status: "live",
      featured: true,
      href: "/projects/bill-splitter/",
      description: "Split itemized checks with custom subsets, weighted shares, tax/tip rules, and penny-perfect settlements.",
      tags: ["math", "money", "group"]
    },
    {
      slug: "scratchpad",
      name: "Scratchpad",
      category: "Text & Writing",
      status: "planned",
      featured: false,
      href: "/projects/scratchpad/",
      description: "Distraction-free auto-saving notes tab backed purely by localStorage in your browser.",
      tags: ["notes", "markdown", "local"]
    },
    {
      slug: "diff",
      name: "Diff Checker",
      category: "Dev Tools",
      status: "planned",
      featured: false,
      href: "/projects/diff/",
      description: "Paste two snippets of text or code and highlight line and inline differences locally.",
      tags: ["compare", "text", "code"]
    },
    {
      slug: "timezones",
      name: "Timezones",
      category: "Everyday",
      status: "planned",
      featured: false,
      href: "/projects/timezones/",
      description: "Line up multiple cities on a single scrubbable timeline to plan calls without mental math.",
      tags: ["time", "clock", "schedule"]
    },
    {
      slug: "color-lab",
      name: "Color Lab",
      category: "Design",
      status: "planned",
      featured: false,
      href: "/projects/color-lab/",
      description: "Convert HEX, RGB, and HSL values, check WCAG contrast ratios, and tweak quick palettes.",
      tags: ["css", "contrast", "palette"]
    }
  ];
})();
