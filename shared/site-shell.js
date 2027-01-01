/* Drop-in site shell for terribleateverything.github.io.
 * Reads <body data-page data-title data-crumb data-parent data-parent-href>
 * to inject the skip link, frosted navbar, theme popover, FX toggle,
 * automatic subpage breadcrumb, footer, and background canvas.
 * Exposes window.TAE for tools & future overlays to read/react to state.
 */
(function () {
  var THEMES = [
    { id: "nebula", name: "Nebula", desc: "Purply galaxy dark", color: "#0c0918" },
    { id: "daylight", name: "Daylight", desc: "Lavender-tinted light", color: "#f6f3fc" },
    { id: "midnight", name: "Midnight", desc: "OLED blue-black", color: "#04070e" },
    { id: "ember", name: "Ember", desc: "Warm twilight dark", color: "#130b0f" }
  ];

  var THEME_MAP = {};
  THEMES.forEach(function (t) { THEME_MAP[t.id] = t; });

  var listeners = [];
  var themeMenuOpen = false;
  var GITHUB_URL = "https://github.com/terribleateverything";

  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }

  function safeSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (_) {}
  }

  function getTheme() {
    var current = document.documentElement.getAttribute("data-theme");
    return current && THEME_MAP[current] ? current : "nebula";
  }

  function getFX() {
    return document.documentElement.getAttribute("data-fx") === "off" ? "off" : "on";
  }

  function notify() {
    var payload = { theme: getTheme(), fx: getFX() };
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](payload); } catch (_) {}
    }
  }

  function setTheme(id, skipSave) {
    if (!THEME_MAP[id]) return;
    document.documentElement.setAttribute("data-theme", id);
    document.documentElement.style.colorScheme = id === "daylight" ? "light" : "dark";
    if (!skipSave) safeSet("tae_theme", id);
    syncControls();
    notify();
  }

  function setFX(state, skipSave) {
    var normalized = state === "off" ? "off" : "on";
    document.documentElement.setAttribute("data-fx", normalized);
    if (!skipSave) safeSet("tae_fx", normalized);
    syncControls();
    notify();
  }

  function toggleFX() {
    setFX(getFX() === "on" ? "off" : "on");
  }

  function onChange(fn) {
    if (typeof fn === "function") listeners.push(fn);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function readPinned() {
    try {
      var raw = safeGet("tae_pinned_projects");
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(function (x) { return typeof x === "string"; }) : [];
    } catch (_) {
      return [];
    }
  }

  function writePinned(list) {
    safeSet("tae_pinned_projects", JSON.stringify(list));
  }

  function renderProjectCard(project, options) {
    var opts = options || {};
    var showPin = Boolean(opts.showPin);
    var isPinned = Boolean(opts.isPinned);
    var isLive = project.status === "live";
    var isReserved = project.status === "reserved";

    var statusClass = isLive ? "live" : isReserved ? "reserved" : "planned";
    var statusLabel = isLive ? "Live" : isReserved ? "Reserved" : "Coming soon";
    var cardClass = "project-card" + (isLive ? "" : " project-card--planned");

    var pinButtonHtml = showPin
      ? '<button type="button" class="pin-btn" data-pin-slug="' + escapeHtml(project.slug) + '"' +
        ' aria-pressed="' + (isPinned ? "true" : "false") + '"' +
        ' aria-label="' + (isPinned ? "Unpin " : "Pin ") + escapeHtml(project.name) + '"' +
        ' title="' + (isPinned ? "Unpin favorite" : "Pin to top") + '">' +
          '<svg viewBox="0 0 24 24" fill="' + (isPinned ? "currentColor" : "none") + '" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<polygon points="12 2.5 14.9 8.6 21.6 9.5 16.7 14.2 17.9 20.9 12 17.7 6.1 20.9 7.3 14.2 2.4 9.5 9.1 8.6 12 2.5"></polygon>' +
          '</svg>' +
        '</button>'
      : "";

    var tagsHtml = (project.tags || []).slice(0, 3).map(function (tag) {
      return '<span class="tag-pill">#' + escapeHtml(tag) + '</span>';
    }).join("");

    var creditHtml = "";
    if (project.creditText) {
      if (project.creditUrl) {
        creditHtml = '<p class="project-card__meta">Powered by <a href="' + escapeHtml(project.creditUrl) + '" target="_blank" rel="noopener noreferrer">p2r3/convert</a> (<a href="https://convert.to.it" target="_blank" rel="noopener noreferrer">convert.to.it</a>) &middot; PortalRunner &amp; contributors, GPL-2.0-or-later.</p>';
      } else {
        creditHtml = '<p class="project-card__meta">' + escapeHtml(project.creditText) + '</p>';
      }
    }

    var actionHtml = isLive
      ? '<a class="project-card__launch" href="' + escapeHtml(project.href) + '">Open tool <span aria-hidden="true">&rarr;</span></a>'
      : '<span class="project-card__route">' + escapeHtml(project.href) + '</span>';

    return (
      '<article class="' + cardClass + '" data-slug="' + escapeHtml(project.slug) + '">' +
        '<div class="project-card__top">' +
          '<div class="project-card__title-group">' +
            '<span class="project-card__cat">' + escapeHtml(project.category) + '</span>' +
            '<h3 class="project-card__title">' + escapeHtml(project.name) + '</h3>' +
          '</div>' +
          '<div class="project-card__controls">' +
            '<span class="status-badge status-badge--' + statusClass + '">' + statusLabel + '</span>' +
            pinButtonHtml +
          '</div>' +
        '</div>' +
        '<p class="project-card__desc">' + escapeHtml(project.description) + '</p>' +
        creditHtml +
        '<div class="project-card__footer">' +
          '<div class="project-card__tags">' + tagsHtml + '</div>' +
          actionHtml +
        '</div>' +
      '</article>'
    );
  }

  function syncControls() {
    var theme = getTheme();
    var fx = getFX();

    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme && THEME_MAP[theme] && THEME_MAP[theme].color) {
      metaTheme.setAttribute("content", THEME_MAP[theme].color);
    }

    var triggerDot = document.getElementById("tae-theme-dot");
    if (triggerDot) {
      triggerDot.style.background = "var(--swatch-" + theme + ")";
    }

    var trigger = document.getElementById("tae-theme-btn");
    if (trigger && THEME_MAP[theme]) {
      trigger.setAttribute("aria-label", "Theme: " + THEME_MAP[theme].name + ". Open theme picker");
    }

    var options = document.querySelectorAll(".theme-option[data-theme-value]");
    options.forEach(function (btn) {
      var val = btn.getAttribute("data-theme-value");
      btn.setAttribute("aria-checked", val === theme ? "true" : "false");
    });

    var fxBtn = document.getElementById("tae-fx-btn");
    if (fxBtn) {
      var isOn = fx === "on";
      fxBtn.setAttribute("aria-pressed", isOn ? "true" : "false");
      fxBtn.setAttribute("aria-label", isOn ? "Visual effects on. Turn off" : "Visual effects off. Turn on");
      fxBtn.setAttribute("title", isOn ? "Background FX: On" : "Background FX: Off");
    }
  }

  function setThemeMenuOpen(open) {
    themeMenuOpen = Boolean(open);
    var menu = document.getElementById("tae-theme-menu");
    var trigger = document.getElementById("tae-theme-btn");
    if (!menu || !trigger) return;
    menu.classList.toggle("is-open", themeMenuOpen);
    trigger.setAttribute("aria-expanded", themeMenuOpen ? "true" : "false");
  }

  function buildHeader(page) {
    var themeOptionsHtml = THEMES.map(function (t) {
      return (
        '<button type="button" class="theme-option" role="menuitemradio" aria-checked="false" data-theme-value="' + t.id + '">' +
          '<span class="theme-option__swatch" style="background: var(--swatch-' + t.id + ');" aria-hidden="true"></span>' +
          '<span class="theme-option__text">' +
            '<span class="theme-option__name">' + escapeHtml(t.name) + '</span>' +
            '<span class="theme-option__desc">' + escapeHtml(t.desc) + '</span>' +
          '</span>' +
          '<svg class="theme-option__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<polyline points="20 6 9 17 4 12"></polyline>' +
          '</svg>' +
        '</button>'
      );
    }).join("");

    var homeCurrent = page === "home" ? ' aria-current="page"' : "";
    var projCurrent = (page === "projects" || page === "tool") ? ' aria-current="page"' : "";

    var header = document.createElement("header");
    header.className = "site-header";
    header.innerHTML =
      '<nav class="site-nav container" aria-label="Primary">' +
        '<a class="site-brand" href="/" aria-label="terribleateverything — Home">' +
          '<span class="site-brand__mark" aria-hidden="true">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
              '<path d="M12 3l1.9 5.3L19.5 10l-5.6 1.7L12 17l-1.9-5.3L4.5 10l5.6-1.7L12 3z"></path>' +
              '<circle cx="18.5" cy="18.5" r="1.5" fill="currentColor" stroke="none"></circle>' +
            '</svg>' +
          '</span>' +
          '<span class="site-brand__text">terribleateverything</span>' +
        '</a>' +
        '<div class="site-nav__actions">' +
          '<div class="site-nav__links">' +
            '<a class="nav-link" href="/"' + homeCurrent + '>Home</a>' +
            '<a class="nav-link" href="/projects/"' + projCurrent + '>Projects</a>' +
          '</div>' +
          '<span class="nav-divider" aria-hidden="true"></span>' +
          '<div class="nav-control">' +
            '<button type="button" id="tae-theme-btn" class="icon-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="tae-theme-menu">' +
              '<span id="tae-theme-dot" class="theme-swatch-dot" aria-hidden="true"></span>' +
              '<span class="icon-btn__label">Theme</span>' +
            '</button>' +
            '<div id="tae-theme-menu" class="theme-menu" role="menu" aria-label="Choose theme">' +
              '<div class="theme-menu__label">Appearance</div>' +
              themeOptionsHtml +
            '</div>' +
          '</div>' +
          '<button type="button" id="tae-fx-btn" class="icon-btn" aria-pressed="true">' +
            '<svg class="fx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
              '<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z"></path>' +
              '<path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"></path>' +
            '</svg>' +
            '<span class="icon-btn__label">FX</span>' +
          '</button>' +
        '</div>' +
      '</nav>';

    return header;
  }

  function buildBreadcrumb(body, page) {
    if (page === "home") return null;
    var crumb = body.getAttribute("data-crumb");
    if (!crumb) return null;

    var parentLabel = body.getAttribute("data-parent");
    var parentHref = body.getAttribute("data-parent-href");

    var parts = ['<a href="/">&larr; Home</a>'];
    if (parentLabel && parentHref) {
      parts.push('<span class="breadcrumb__sep" aria-hidden="true">/</span>');
      parts.push('<a href="' + escapeHtml(parentHref) + '">' + escapeHtml(parentLabel) + '</a>');
    }
    parts.push('<span class="breadcrumb__sep" aria-hidden="true">/</span>');
    parts.push('<span class="breadcrumb__current" aria-current="page">' + escapeHtml(crumb) + '</span>');

    var wrap = document.createElement("div");
    wrap.className = "breadcrumb-wrap container";
    wrap.innerHTML = '<nav class="breadcrumb" aria-label="Breadcrumb">' + parts.join("") + '</nav>';
    return wrap;
  }

  function buildFooter() {
    var footer = document.createElement("footer");
    footer.className = "site-footer";
    footer.innerHTML =
      '<div class="site-footer__inner container">' +
        '<div class="site-footer__left">' +
          '<span class="mono">terribleateverything.github.io</span>' +
          '<span class="site-footer__dot" aria-hidden="true">&middot;</span>' +
          '<span>Preferences stay local in your browser.</span>' +
        '</div>' +
        '<div class="site-footer__links">' +
          '<a href="/projects/">Projects</a>' +
          '<a href="' + GITHUB_URL + '" target="_blank" rel="noopener noreferrer">GitHub</a>' +
        '</div>' +
      '</div>';
    return footer;
  }

  function mountShell() {
    var body = document.body;
    var page = body.getAttribute("data-page") || "home";
    var main = document.querySelector("main");
    if (main && !main.id) main.id = "main-content";

    // Skip link
    var skip = document.createElement("a");
    skip.className = "skip-link";
    skip.href = "#" + (main ? main.id : "main-content");
    skip.textContent = "Skip to content";

    var header = buildHeader(page);
    var breadcrumb = buildBreadcrumb(body, page);
    var footer = buildFooter();

    // Insert in order at the top of <body>
    var anchor = body.firstChild;
    body.insertBefore(skip, anchor);
    body.insertBefore(header, anchor);
    if (breadcrumb && main) {
      main.parentNode.insertBefore(breadcrumb, main);
    }
    body.appendChild(footer);

    // Mount galaxy background layer
    if (window.TAE_BG && typeof window.TAE_BG.mount === "function") {
      window.TAE_BG.mount();
    }

    // Wire events
    var themeBtn = document.getElementById("tae-theme-btn");
    var themeMenu = document.getElementById("tae-theme-menu");
    var fxBtn = document.getElementById("tae-fx-btn");

    if (themeBtn && themeMenu) {
      themeBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        setThemeMenuOpen(!themeMenuOpen);
      });

      themeMenu.addEventListener("click", function (e) {
        var btn = e.target.closest(".theme-option[data-theme-value]");
        if (!btn) return;
        setTheme(btn.getAttribute("data-theme-value"));
        setThemeMenuOpen(false);
        themeBtn.focus();
      });

      document.addEventListener("click", function (e) {
        if (!themeMenuOpen) return;
        if (!themeMenu.contains(e.target) && e.target !== themeBtn) {
          setThemeMenuOpen(false);
        }
      });

      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && themeMenuOpen) {
          setThemeMenuOpen(false);
          themeBtn.focus();
        }
      });
    }

    if (fxBtn) {
      fxBtn.addEventListener("click", toggleFX);
    }

    // Cross-tab localStorage sync
    window.addEventListener("storage", function (e) {
      if (e.key === "tae_theme" && e.newValue && THEME_MAP[e.newValue]) {
        setTheme(e.newValue, true);
      } else if (e.key === "tae_fx" && (e.newValue === "on" || e.newValue === "off")) {
        setFX(e.newValue, true);
      }
    });

    // React to OS reduced-motion changes only if user hasn't explicitly chosen FX
    try {
      var mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      var onMotionChange = function (evt) {
        var explicit = safeGet("tae_fx");
        if (explicit !== "on" && explicit !== "off") {
          setFX(evt.matches ? "off" : "on", true);
        }
      };
      if (mq.addEventListener) mq.addEventListener("change", onMotionChange);
    } catch (_) {}

    syncControls();
  }

  window.TAE = {
    themes: THEMES,
    getTheme: getTheme,
    setTheme: setTheme,
    getFX: getFX,
    setFX: setFX,
    toggleFX: toggleFX,
    onChange: onChange,
    safeGet: safeGet,
    safeSet: safeSet,
    readPinned: readPinned,
    writePinned: writePinned,
    renderProjectCard: renderProjectCard,
    escapeHtml: escapeHtml
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountShell);
  } else {
    mountShell();
  }
})();
