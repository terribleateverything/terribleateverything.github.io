/* terribleateverything.github.io — Converter Overlay (CSP-safe external script)
 * - Reads shared root-domain localStorage keys (tae_theme, tae_fx)
 * - Uses data-tae-theme / data-tae-fx so upstream ThemeStore.ts never clobbers
 *   our 4 site presets, while keeping upstream data-theme synced (light | dark)
 * - Injects compact Hub / Projects nav bar + GPL-2.0-or-later attribution footer
 * - Zero inline handlers, zero external requests, zero eval.
 */
(function () {
  var THEMES = ["nebula", "daylight", "midnight", "ember"];
  var THEME_LABELS = {
    nebula: "Nebula",
    daylight: "Daylight",
    midnight: "Midnight",
    ember: "Ember"
  };

  var syncingUpstream = false;

  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }

  function safeSet(key, val) {
    try { window.localStorage.setItem(key, val); } catch (_) {}
  }

  function readTheme() {
    var stored = safeGet("tae_theme");
    return stored && THEMES.indexOf(stored) !== -1 ? stored : "nebula";
  }

  function readFX() {
    var stored = safeGet("tae_fx");
    if (stored === "on" || stored === "off") return stored;
    try {
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return "off";
      }
    } catch (_) {}
    return "on";
  }

  function applyTheme(theme) {
    var root = document.documentElement;
    var safeTheme = THEMES.indexOf(theme) !== -1 ? theme : "nebula";
    var upstreamMode = safeTheme === "daylight" ? "light" : "dark";

    root.setAttribute("data-tae-theme", safeTheme);
    root.style.colorScheme = upstreamMode;

    if (root.getAttribute("data-theme") !== upstreamMode) {
      syncingUpstream = true;
      root.setAttribute("data-theme", upstreamMode);
      syncingUpstream = false;
    }

    var themeBtn = document.getElementById("tae-conv-theme-btn");
    if (themeBtn) {
      themeBtn.textContent = "Theme: " + (THEME_LABELS[safeTheme] || safeTheme);
      themeBtn.setAttribute("aria-label", "Active theme " + (THEME_LABELS[safeTheme] || safeTheme) + ". Click to switch theme.");
    }
  }

  function applyFX(fx) {
    var safeFx = fx === "off" ? "off" : "on";
    document.documentElement.setAttribute("data-tae-fx", safeFx);

    var fxBtn = document.getElementById("tae-conv-fx-btn");
    if (fxBtn) {
      var isOn = safeFx === "on";
      fxBtn.textContent = isOn ? "FX: On" : "FX: Off";
      fxBtn.setAttribute("aria-pressed", isOn ? "true" : "false");
    }
  }

  // Apply synchronously in <head> to prevent flash of wrong theme
  applyTheme(readTheme());
  applyFX(readFX());

  // Prevent upstream ThemeStore.ts from flipping data-theme out of sync with tae_theme
  if (typeof MutationObserver !== "undefined") {
    var obs = new MutationObserver(function () {
      if (syncingUpstream) return;
      var expected = readTheme() === "daylight" ? "light" : "dark";
      if (document.documentElement.getAttribute("data-theme") !== expected) {
        syncingUpstream = true;
        document.documentElement.setAttribute("data-theme", expected);
        syncingUpstream = false;
      }
    });
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"]
    });
  }

  function makeLink(href, text, className, external) {
    var a = document.createElement("a");
    a.href = href;
    a.textContent = text;
    if (className) a.className = className;
    if (external) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    return a;
  }

  function mountNav() {
    if (document.getElementById("tae-conv-nav")) return;

    var nav = document.createElement("nav");
    nav.id = "tae-conv-nav";
    nav.className = "tae-conv-nav";
    nav.setAttribute("aria-label", "Site navigation");

    var crumbs = document.createElement("div");
    crumbs.className = "tae-conv-nav__crumbs";

    var homeLink = makeLink("/", "\u2190 Hub", "tae-conv-nav__link tae-conv-nav__hub-label", false);
    var sep1 = document.createElement("span");
    sep1.className = "tae-conv-nav__sep tae-conv-nav__sep--hub";
    sep1.setAttribute("aria-hidden", "true");
    sep1.textContent = "/";

    var projLink = makeLink("/projects/", "Projects", "tae-conv-nav__link", false);
    projLink.setAttribute("aria-label", "Back to Projects directory");

    var sep2 = document.createElement("span");
    sep2.className = "tae-conv-nav__sep tae-conv-nav__sep--cur";
    sep2.setAttribute("aria-hidden", "true");
    sep2.textContent = "/";

    var cur = document.createElement("span");
    cur.className = "tae-conv-nav__cur";
    cur.setAttribute("aria-current", "page");
    cur.textContent = "Converter";

    crumbs.appendChild(homeLink);
    crumbs.appendChild(sep1);
    crumbs.appendChild(projLink);
    crumbs.appendChild(sep2);
    crumbs.appendChild(cur);

    var controls = document.createElement("div");
    controls.className = "tae-conv-nav__controls";

    var themeBtn = document.createElement("button");
    themeBtn.id = "tae-conv-theme-btn";
    themeBtn.type = "button";
    themeBtn.className = "tae-conv-btn";
    themeBtn.addEventListener("click", function () {
      var current = readTheme();
      var next = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length];
      safeSet("tae_theme", next);
      applyTheme(next);
    });

    var fxBtn = document.createElement("button");
    fxBtn.id = "tae-conv-fx-btn";
    fxBtn.type = "button";
    fxBtn.className = "tae-conv-btn";
    fxBtn.addEventListener("click", function () {
      var next = readFX() === "on" ? "off" : "on";
      safeSet("tae_fx", next);
      applyFX(next);
    });

    controls.appendChild(themeBtn);
    controls.appendChild(fxBtn);

    nav.appendChild(crumbs);
    nav.appendChild(controls);

    document.body.insertBefore(nav, document.body.firstChild);
    applyTheme(readTheme());
    applyFX(readFX());
  }

  function mountAttribution() {
    if (document.getElementById("tae-conv-credit")) return;

    var bar = document.createElement("aside");
    bar.id = "tae-conv-credit";
    bar.className = "tae-conv-credit";
    bar.setAttribute("aria-label", "Attribution and license");

    var copy = document.createElement("div");
    var strong = document.createElement("strong");
    strong.textContent = "Powered by p2r3/convert (convert.to.it)";
    copy.appendChild(strong);
    copy.appendChild(document.createTextNode(" — created by PortalRunner & contributors. 100% on-device conversion; theme & nav overlay by terribleateverything."));

    var links = document.createElement("div");
    links.className = "tae-conv-credit__links";
    links.appendChild(makeLink("https://github.com/p2r3/convert", "Source (GitHub)", "", true));
    links.appendChild(makeLink("https://convert.to.it", "convert.to.it", "", true));
    links.appendChild(makeLink("./LICENSE", "GPL-2.0-or-later License", "", false));

    bar.appendChild(copy);
    bar.appendChild(links);

    document.body.appendChild(bar);
  }

  function mount() {
    mountNav();
    mountAttribution();
  }

  // Keep synced if another tab changes theme or FX
  window.addEventListener("storage", function (e) {
    if (e.key === "tae_theme") applyTheme(readTheme());
    else if (e.key === "tae_fx") applyFX(readFX());
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();
