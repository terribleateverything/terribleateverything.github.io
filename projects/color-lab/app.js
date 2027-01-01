/* Color Lab — Gradient Builder, WCAG 2.1 Contrast Studio & Palette Generator
 * localStorage namespace: tae_color_lab_*
 */
(function () {
  var KEYS = {
    state: "tae_color_lab_state"
  };

  var GALAXY_PRESETS = [
    ["#0c0918", "#5b21b6", "#c084fc"],
    ["#071024", "#0e7490", "#38bdf8"],
    ["#1f0a1d", "#9d174d", "#fb923c"],
    ["#091426", "#4338ca", "#2dd4bf"],
    ["#160c28", "#7e22ce", "#f472b6"]
  ];

  var state = {
    tab: "gradient",
    gradType: "linear",
    angle: 135,
    shape: "circle",
    stops: [
      { id: "s1", color: "#0c0918", pos: 0 },
      { id: "s2", color: "#5b21b6", pos: 52 },
      { id: "s3", color: "#a78bfa", pos: 100 }
    ],
    fg: "#f5f2ff",
    bg: "#0c0918",
    baseColor: "#a78bfa",
    copyFmt: "hex"
  };

  var toastTimer = null;
  var els = {};

  function uid() {
    return "st_" + Math.random().toString(36).slice(2, 8);
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeGet(k) {
    try { return window.localStorage.getItem(k); } catch (_) { return null; }
  }
  function safeSet(k, v) {
    try { window.localStorage.setItem(k, v); } catch (_) {}
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { els.toast.hidden = true; }, 2200);
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* ---------- Color Conversion Math ---------- */

  function normalizeHex(raw) {
    if (!raw) return null;
    var s = String(raw).trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{3}$/.test(s)) {
      s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
    return "#" + s.toLowerCase();
  }

  function hexToRgb(hex) {
    var h = normalizeHex(hex);
    if (!h) return null;
    return {
      r: parseInt(h.slice(1, 3), 16),
      g: parseInt(h.slice(3, 5), 16),
      b: parseInt(h.slice(5, 7), 16)
    };
  }

  function rgbToHex(r, g, b) {
    var toH = function (n) { return clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0"); };
    return "#" + toH(r) + toH(g) + toH(b);
  }

  function rgbToHsl(r, g, b) {
    var rn = r / 255, gn = g / 255, bn = b / 255;
    var max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    var h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h /= 6;
    }
    return { h: Math.round(h * 360) % 360, s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function hslToRgb(h, s, l) {
    var hn = ((h % 360) + 360) % 360 / 360;
    var sn = clamp(s, 0, 100) / 100;
    var ln = clamp(l, 0, 100) / 100;
    if (sn === 0) {
      var v = Math.round(ln * 255);
      return { r: v, g: v, b: v };
    }
    var hue2rgb = function (p, q, t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    var q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
    var p = 2 * ln - q;
    return {
      r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
      g: Math.round(hue2rgb(p, q, hn) * 255),
      b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
    };
  }

  function hslToHex(h, s, l) {
    var rgb = hslToRgb(h, s, l);
    return rgbToHex(rgb.r, rgb.g, rgb.b);
  }

  function parseRgbString(str) {
    var m = /rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)/i.exec(str);
    if (!m) return null;
    return rgbToHex(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  function parseHslString(str) {
    var m = /hsl\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)%?\s*,\s*(\d+(?:\.\d+)?)%?\s*\)/i.exec(str);
    if (!m) return null;
    return hslToHex(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  function formatColor(hex, fmt) {
    var rgb = hexToRgb(hex);
    if (!rgb) return hex;
    if (fmt === "rgb") return "rgb(" + rgb.r + ", " + rgb.g + ", " + rgb.b + ")";
    if (fmt === "hsl") {
      var hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
      return "hsl(" + hsl.h + ", " + hsl.s + "%, " + hsl.l + "%)";
    }
    return hex.toLowerCase();
  }

  /* ---------- Exact WCAG 2.1 Relative Luminance & Contrast Ratio ---------- */

  function channelLum(c) {
    var s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }

  function relativeLuminance(hex) {
    var rgb = hexToRgb(hex);
    if (!rgb) return 0;
    return 0.2126 * channelLum(rgb.r) + 0.7152 * channelLum(rgb.g) + 0.0722 * channelLum(rgb.b);
  }

  function contrastRatio(hexA, hexB) {
    var l1 = relativeLuminance(hexA);
    var l2 = relativeLuminance(hexB);
    var lighter = Math.max(l1, l2);
    var darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
  }

  function suggestPassingShade(fgHex, bgHex) {
    var fgRgb = hexToRgb(fgHex);
    if (!fgRgb) return fgHex;
    var fgHsl = rgbToHsl(fgRgb.r, fgRgb.g, fgRgb.b);
    var target = 4.55;

    var bestCand = null;
    var bestDist = Infinity;

    [1, -1].forEach(function (dir) {
      for (var step = 0; step <= 100; step++) {
        var candL = fgHsl.l + dir * step;
        if (candL < 0 || candL > 100) break;
        var cand = hslToHex(fgHsl.h, fgHsl.s, candL);
        if (contrastRatio(cand, bgHex) >= target) {
          if (step < bestDist) {
            bestDist = step;
            bestCand = cand;
          }
          break;
        }
      }
    });

    if (bestCand) return bestCand;
    return contrastRatio("#ffffff", bgHex) >= contrastRatio("#000000", bgHex) ? "#ffffff" : "#000000";
  }

  /* ---------- Persistence ---------- */

  function save() {
    safeSet(KEYS.state, JSON.stringify(state));
  }

  function load() {
    try {
      var raw = safeGet(KEYS.state);
      if (!raw) return;
      var s = JSON.parse(raw);
      if (["gradient", "contrast", "palette"].indexOf(s.tab) >= 0) state.tab = s.tab;
      if (["linear", "radial", "conic"].indexOf(s.gradType) >= 0) state.gradType = s.gradType;
      if (Number.isFinite(s.angle)) state.angle = clamp(s.angle, 0, 360);
      if (s.shape === "circle" || s.shape === "ellipse") state.shape = s.shape;
      if (Array.isArray(s.stops) && s.stops.length >= 2) {
        state.stops = s.stops.filter(function (st) { return normalizeHex(st.color); }).map(function (st) {
          return { id: st.id || uid(), color: normalizeHex(st.color), pos: clamp(Number(st.pos) || 0, 0, 100) };
        });
      }
      if (normalizeHex(s.fg)) state.fg = normalizeHex(s.fg);
      if (normalizeHex(s.bg)) state.bg = normalizeHex(s.bg);
      if (normalizeHex(s.baseColor)) state.baseColor = normalizeHex(s.baseColor);
      if (["hex", "rgb", "hsl"].indexOf(s.copyFmt) >= 0) state.copyFmt = s.copyFmt;
    } catch (_) {}
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast("Copied " + label); }, function () { fallbackCopy(text, label); });
    } else {
      fallbackCopy(text, label);
    }
  }

  function fallbackCopy(text, label) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); showToast("Copied " + label); } catch (_) {}
    document.body.removeChild(ta);
  }

  /* ---------- Gradient Builder ---------- */

  function buildGradientCss() {
    var stopsStr = state.stops.map(function (s) {
      return s.color + " " + s.pos + "%";
    }).join(", ");

    if (state.gradType === "radial") {
      return "radial-gradient(" + state.shape + " at center, " + stopsStr + ")";
    }
    if (state.gradType === "conic") {
      return "conic-gradient(from " + state.angle + "deg at 50% 50%, " + stopsStr + ")";
    }
    return "linear-gradient(" + state.angle + "deg, " + stopsStr + ")";
  }

  function renderGradient() {
    document.querySelectorAll("[data-grad-type]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-grad-type") === state.gradType ? "true" : "false");
    });

    els.angleField.hidden = state.gradType === "radial";
    els.shapeField.hidden = state.gradType !== "radial";
    els.angleInput.value = String(state.angle);
    els.angleVal.textContent = String(state.angle);
    els.shapeSelect.value = state.shape;

    var cssVal = buildGradientCss();
    els.gradPreview.style.background = cssVal;
    els.gradCss.textContent = "background: " + cssVal + ";";

    els.stopsList.innerHTML = state.stops.map(function (s, idx) {
      return (
        '<div class="stop-row" data-stop-id="' + esc(s.id) + '">' +
          '<input type="color" class="color-swatch-input" data-stop-color value="' + esc(s.color) + '" aria-label="Stop ' + (idx + 1) + ' color">' +
          '<input type="text" class="input mono stop-hex" data-stop-hex value="' + esc(s.color) + '" aria-label="Stop ' + (idx + 1) + ' hex">' +
          '<div class="stop-pos-wrap">' +
            '<input type="range" min="0" max="100" data-stop-pos value="' + s.pos + '" aria-label="Stop ' + (idx + 1) + ' position">' +
            '<span class="stop-pos-val">' + s.pos + '%</span>' +
          '</div>' +
          '<div class="stop-actions">' +
            '<button type="button" class="icon-tool" data-stop-action="up" ' + (idx === 0 ? "disabled" : "") + ' aria-label="Move stop up">&uarr;</button>' +
            '<button type="button" class="icon-tool" data-stop-action="down" ' + (idx === state.stops.length - 1 ? "disabled" : "") + ' aria-label="Move stop down">&darr;</button>' +
            '<button type="button" class="icon-tool" data-stop-action="del" ' + (state.stops.length <= 2 ? "disabled" : "") + ' aria-label="Remove stop">&times;</button>' +
          '</div>' +
        '</div>'
      );
    }).join("");
  }

  /* ---------- Contrast Checker ---------- */

  function renderContrast(skipInputId) {
    var fg = state.fg;
    var bg = state.bg;

    if (skipInputId !== "cl-fg-picker") els.fgPicker.value = fg;
    if (skipInputId !== "cl-fg-hex") els.fgHex.value = fg;
    if (skipInputId !== "cl-fg-rgb") els.fgRgb.value = formatColor(fg, "rgb");
    if (skipInputId !== "cl-fg-hsl") els.fgHsl.value = formatColor(fg, "hsl");

    if (skipInputId !== "cl-bg-picker") els.bgPicker.value = bg;
    if (skipInputId !== "cl-bg-hex") els.bgHex.value = bg;
    if (skipInputId !== "cl-bg-rgb") els.bgRgb.value = formatColor(bg, "rgb");
    if (skipInputId !== "cl-bg-hsl") els.bgHsl.value = formatColor(bg, "hsl");

    var ratio = contrastRatio(fg, bg);
    els.ratioVal.textContent = ratio.toFixed(2) + " : 1";

    var checks = [
      { label: "Normal text AA (4.5:1)", pass: ratio >= 4.5 },
      { label: "Normal text AAA (7:1)", pass: ratio >= 7 },
      { label: "Large text AA (3:1)", pass: ratio >= 3 },
      { label: "Large text AAA (4.5:1)", pass: ratio >= 4.5 },
      { label: "UI / Icons AA (3:1)", pass: ratio >= 3 }
    ];

    els.badges.innerHTML = checks.map(function (c) {
      return (
        '<div class="wcag-pill ' + (c.pass ? "wcag-pill--pass" : "wcag-pill--fail") + '">' +
          '<span>' + esc(c.label) + '</span>' +
          '<span class="wcag-status">' + (c.pass ? "PASS" : "FAIL") + '</span>' +
        '</div>'
      );
    }).join("");

    els.sampleCard.style.color = fg;
    els.sampleCard.style.backgroundColor = bg;
  }

  /* ---------- Palette Generator ---------- */

  function renderPalette() {
    document.querySelectorAll("[data-copy-fmt]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-copy-fmt") === state.copyFmt ? "true" : "false");
    });

    var rgb = hexToRgb(state.baseColor) || { r: 167, g: 139, b: 250 };
    var hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    els.basePicker.value = state.baseColor;
    if (document.activeElement !== els.baseHex) els.baseHex.value = state.baseColor;

    var groups = [
      {
        title: "Complementary",
        colors: [state.baseColor, hslToHex(hsl.h + 180, hsl.s, hsl.l)]
      },
      {
        title: "Analogous",
        colors: [
          hslToHex(hsl.h - 30, hsl.s, hsl.l),
          state.baseColor,
          hslToHex(hsl.h + 30, hsl.s, hsl.l)
        ]
      },
      {
        title: "Triadic",
        colors: [
          state.baseColor,
          hslToHex(hsl.h + 120, hsl.s, hsl.l),
          hslToHex(hsl.h + 240, hsl.s, hsl.l)
        ]
      },
      {
        title: "Split-Complementary",
        colors: [
          state.baseColor,
          hslToHex(hsl.h + 150, hsl.s, hsl.l),
          hslToHex(hsl.h + 210, hsl.s, hsl.l)
        ]
      },
      {
        title: "Tints & Shades Scale",
        colors: [95, 86, 76, 65, 55, 45, 35, 25, 16, 8].map(function (l) {
          return hslToHex(hsl.h, Math.min(92, Math.max(20, hsl.s)), l);
        })
      }
    ];

    els.palettesWrap.innerHTML = groups.map(function (g) {
      var sw = g.colors.map(function (hex) {
        var display = formatColor(hex, state.copyFmt);
        return (
          '<button type="button" class="swatch-btn" data-copy-color="' + esc(display) + '" title="Copy ' + esc(display) + '">' +
            '<span class="swatch-chip" style="background:' + esc(hex) + '"></span>' +
            '<span class="swatch-label">' + esc(display) + '</span>' +
          '</button>'
        );
      }).join("");
      return '<div class="panel pal-card"><h2 class="pal-card__title">' + esc(g.title) + '</h2><div class="swatch-row">' + sw + '</div></div>';
    }).join("");
  }

  function buildTokensSnippet() {
    var rgb = hexToRgb(state.baseColor) || { r: 167, g: 139, b: 250 };
    var hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    var bgBase = hslToHex(hsl.h, 38, 6);
    var bgElev = hslToHex(hsl.h, 34, 10);
    var accent = state.baseColor;
    var accentHover = hslToHex(hsl.h, Math.min(100, hsl.s + 6), Math.min(88, hsl.l + 10));
    var textPrimary = hslToHex(hsl.h, 30, 96);
    var textSecondary = hslToHex(hsl.h, 24, 78);
    var textMuted = hslToHex(hsl.h, 20, 60);
    var accentContrast = relativeLuminance(accent) > 0.35 ? hslToHex(hsl.h, 40, 8) : "#ffffff";

    return [
      '/* Paste into /shared/tokens.css as a new [data-theme="custom"] preset */',
      '[data-theme="custom"] {',
      '  color-scheme: dark;',
      '  --bg-base: ' + bgBase + ';',
      '  --bg-elevated: ' + bgElev + ';',
      '  --nebula-a: ' + formatColor(hslToHex(hsl.h, 70, 50), "rgb").replace("rgb(", "rgba(").replace(")", ", 0.26)") + ';',
      '  --nebula-b: ' + formatColor(hslToHex(hsl.h + 45, 70, 56), "rgb").replace("rgb(", "rgba(").replace(")", ", 0.16)") + ';',
      '  --nebula-c: ' + formatColor(hslToHex(hsl.h - 45, 72, 54), "rgb").replace("rgb(", "rgba(").replace(")", ", 0.12)") + ';',
      '  --surface: ' + formatColor(bgElev, "rgb").replace("rgb(", "rgba(").replace(")", ", 0.66)") + ';',
      '  --border: ' + formatColor(accentHover, "rgb").replace("rgb(", "rgba(").replace(")", ", 0.16)") + ';',
      '  --border-strong: ' + formatColor(accentHover, "rgb").replace("rgb(", "rgba(").replace(")", ", 0.32)") + ';',
      '  --text-primary: ' + textPrimary + ';',
      '  --text-secondary: ' + textSecondary + ';',
      '  --text-muted: ' + textMuted + ';',
      '  --accent: ' + accent + ';',
      '  --accent-hover: ' + accentHover + ';',
      '  --accent-contrast: ' + accentContrast + ';',
      '}'
    ].join("\n");
  }

  function setTab(tab) {
    state.tab = tab;
    save();
    document.querySelectorAll(".cl-tab[data-tab]").forEach(function (b) {
      b.setAttribute("aria-selected", b.getAttribute("data-tab") === tab ? "true" : "false");
    });
    els.panelGradient.hidden = tab !== "gradient";
    els.panelContrast.hidden = tab !== "contrast";
    els.panelPalette.hidden = tab !== "palette";
  }

  function bindEvents() {
    document.querySelectorAll(".cl-tab[data-tab]").forEach(function (b) {
      b.addEventListener("click", function () { setTab(b.getAttribute("data-tab")); });
    });

    // Gradient
    document.querySelectorAll("[data-grad-type]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.gradType = b.getAttribute("data-grad-type");
        save();
        renderGradient();
      });
    });

    els.angleInput.addEventListener("input", function () {
      state.angle = Number(els.angleInput.value);
      save();
      renderGradient();
    });

    els.shapeSelect.addEventListener("change", function () {
      state.shape = els.shapeSelect.value;
      save();
      renderGradient();
    });

    els.addStop.addEventListener("click", function () {
      var randH = Math.floor(Math.random() * 360);
      state.stops.push({ id: uid(), color: hslToHex(randH, 72, 62), pos: 100 });
      save();
      renderGradient();
    });

    els.randGrad.addEventListener("click", function () {
      var preset = GALAXY_PRESETS[Math.floor(Math.random() * GALAXY_PRESETS.length)];
      state.angle = Math.floor(Math.random() * 360);
      state.stops = preset.map(function (c, idx) {
        return { id: uid(), color: c, pos: Math.round((idx / (preset.length - 1)) * 100) };
      });
      save();
      renderGradient();
      showToast("Generated galaxy preset");
    });

    els.stopsList.addEventListener("input", function (e) {
      var row = e.target.closest(".stop-row[data-stop-id]");
      if (!row) return;
      var stop = state.stops.find(function (s) { return s.id === row.getAttribute("data-stop-id"); });
      if (!stop) return;

      if (e.target.hasAttribute("data-stop-color")) {
        stop.color = normalizeHex(e.target.value) || stop.color;
        row.querySelector("[data-stop-hex]").value = stop.color;
      } else if (e.target.hasAttribute("data-stop-hex")) {
        var norm = normalizeHex(e.target.value);
        if (!norm) return;
        stop.color = norm;
        row.querySelector("[data-stop-color]").value = norm;
      } else if (e.target.hasAttribute("data-stop-pos")) {
        stop.pos = Number(e.target.value);
        row.querySelector(".stop-pos-val").textContent = stop.pos + "%";
      }
      save();
      var cssVal = buildGradientCss();
      els.gradPreview.style.background = cssVal;
      els.gradCss.textContent = "background: " + cssVal + ";";
    });

    els.stopsList.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-stop-action]");
      if (!btn) return;
      var row = btn.closest(".stop-row[data-stop-id]");
      if (!row) return;
      var idx = state.stops.findIndex(function (s) { return s.id === row.getAttribute("data-stop-id"); });
      if (idx === -1) return;
      var act = btn.getAttribute("data-stop-action");
      if (act === "up" && idx > 0) {
        var t = state.stops[idx - 1]; state.stops[idx - 1] = state.stops[idx]; state.stops[idx] = t;
      } else if (act === "down" && idx < state.stops.length - 1) {
        var t2 = state.stops[idx + 1]; state.stops[idx + 1] = state.stops[idx]; state.stops[idx] = t2;
      } else if (act === "del" && state.stops.length > 2) {
        state.stops.splice(idx, 1);
      }
      save();
      renderGradient();
    });

    els.copyCss.addEventListener("click", function () {
      copyText("background: " + buildGradientCss() + ";", "CSS gradient");
    });

    els.copyTw.addEventListener("click", function () {
      var tw = "bg-[" + buildGradientCss().replace(/\s+/g, "_") + "]";
      copyText(tw, "Tailwind snippet");
    });

    // Contrast
    function bindContrastInput(inputEl, which, parser) {
      inputEl.addEventListener("input", function () {
        var hex = parser(inputEl.value);
        if (!hex) return;
        state[which] = hex;
        save();
        renderContrast(inputEl.id);
      });
    }
    bindContrastInput(els.fgPicker, "fg", normalizeHex);
    bindContrastInput(els.fgHex, "fg", normalizeHex);
    bindContrastInput(els.fgRgb, "fg", parseRgbString);
    bindContrastInput(els.fgHsl, "fg", parseHslString);
    bindContrastInput(els.bgPicker, "bg", normalizeHex);
    bindContrastInput(els.bgHex, "bg", normalizeHex);
    bindContrastInput(els.bgRgb, "bg", parseRgbString);
    bindContrastInput(els.bgHsl, "bg", parseHslString);

    els.swapColors.addEventListener("click", function () {
      var tmp = state.fg; state.fg = state.bg; state.bg = tmp;
      save();
      renderContrast();
    });

    els.suggestBtn.addEventListener("click", function () {
      var next = suggestPassingShade(state.fg, state.bg);
      state.fg = next;
      save();
      renderContrast();
      showToast("Adjusted foreground to " + next);
    });

    // Palette
    els.basePicker.addEventListener("input", function () {
      state.baseColor = normalizeHex(els.basePicker.value) || state.baseColor;
      save();
      renderPalette();
      if (!els.tokensPanel.hidden) els.tokensOut.textContent = buildTokensSnippet();
    });

    els.baseHex.addEventListener("input", function () {
      var norm = normalizeHex(els.baseHex.value);
      if (!norm) return;
      state.baseColor = norm;
      save();
      renderPalette();
      if (!els.tokensPanel.hidden) els.tokensOut.textContent = buildTokensSnippet();
    });

    document.querySelectorAll("[data-copy-fmt]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.copyFmt = b.getAttribute("data-copy-fmt");
        save();
        renderPalette();
      });
    });

    els.palettesWrap.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-copy-color]");
      if (!btn) return;
      copyText(btn.getAttribute("data-copy-color"), btn.getAttribute("data-copy-color"));
    });

    els.exportTokensBtn.addEventListener("click", function () {
      els.tokensPanel.hidden = false;
      els.tokensOut.textContent = buildTokensSnippet();
      els.tokensPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });

    els.copyTokensBtn.addEventListener("click", function () {
      copyText(els.tokensOut.textContent, "theme tokens");
    });
  }

  function init() {
    els = {
      panelGradient: document.getElementById("cl-panel-gradient"),
      panelContrast: document.getElementById("cl-panel-contrast"),
      panelPalette: document.getElementById("cl-panel-palette"),
      gradPreview: document.getElementById("cl-grad-preview"),
      angleField: document.getElementById("cl-angle-field"),
      angleInput: document.getElementById("cl-grad-angle"),
      angleVal: document.getElementById("cl-angle-val"),
      shapeField: document.getElementById("cl-shape-field"),
      shapeSelect: document.getElementById("cl-grad-shape"),
      addStop: document.getElementById("cl-add-stop"),
      randGrad: document.getElementById("cl-rand-grad"),
      stopsList: document.getElementById("cl-stops-list"),
      gradCss: document.getElementById("cl-grad-css"),
      copyCss: document.getElementById("cl-copy-css"),
      copyTw: document.getElementById("cl-copy-tw"),
      fgPicker: document.getElementById("cl-fg-picker"),
      fgHex: document.getElementById("cl-fg-hex"),
      fgRgb: document.getElementById("cl-fg-rgb"),
      fgHsl: document.getElementById("cl-fg-hsl"),
      bgPicker: document.getElementById("cl-bg-picker"),
      bgHex: document.getElementById("cl-bg-hex"),
      bgRgb: document.getElementById("cl-bg-rgb"),
      bgHsl: document.getElementById("cl-bg-hsl"),
      swapColors: document.getElementById("cl-swap-colors"),
      suggestBtn: document.getElementById("cl-suggest-btn"),
      ratioVal: document.getElementById("cl-ratio-val"),
      badges: document.getElementById("cl-badges"),
      sampleCard: document.getElementById("cl-sample-card"),
      basePicker: document.getElementById("cl-base-picker"),
      baseHex: document.getElementById("cl-base-hex"),
      palettesWrap: document.getElementById("cl-palettes-wrap"),
      exportTokensBtn: document.getElementById("cl-export-tokens-btn"),
      tokensPanel: document.getElementById("cl-tokens-panel"),
      tokensOut: document.getElementById("cl-tokens-out"),
      copyTokensBtn: document.getElementById("cl-copy-tokens-btn"),
      toast: document.getElementById("cl-toast")
    };

    load();
    bindEvents();
    setTab(state.tab);
    renderGradient();
    renderContrast();
    renderPalette();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
