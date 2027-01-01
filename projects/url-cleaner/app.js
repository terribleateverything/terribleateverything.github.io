/* URL Cleaner & Batch Stripper — 100% client-side, localStorage namespaced under tae_url_cleaner_* */
(function () {
  var KEYS = {
    rules: "tae_url_cleaner_rules",
    mode: "tae_url_cleaner_mode"
  };

  var BUILTIN_PREFIXES = ["utm_", "ga_", "hsa_", "pk_", "mtm_", "oly_"];
  var BUILTIN_EXACT = [
    "fbclid", "gclid", "gclsrc", "dclid", "gbraid", "wbraid",
    "yclid", "msclkid", "ttclid", "twclid", "li_fat_id",
    "igshid", "igsh", "mc_cid", "mc_eid",
    "si", "ref", "ref_src", "ref_url", "referrer",
    "mkt_tok", "spm", "scm", "s_kwcid", "vero_id", "vero_conv",
    "_openstat", "_hsenc", "_hsmi", "hsctatracking",
    "wickedid", "epik", "scid", "srsltid",
    "mbid", "cmpid", "ncid", "ocid"
  ];

  var REDIRECT_PARAMS = [
    "url", "u", "q", "target", "redirect", "redirect_url",
    "dest", "destination", "redir", "goto"
  ];

  var SHORTENER_HOSTS = {
    "bit.ly": 1, "t.co": 1, "tinyurl.com": 1, "goo.gl": 1, "ow.ly": 1,
    "buff.ly": 1, "is.gd": 1, "rb.gy": 1, "shorturl.at": 1, "amzn.to": 1,
    "youtu.be": 1
  };

  var SAMPLE_SINGLE = "https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Fguide%3Fpage%3D2%26utm_source%3Dnewsletter%26utm_medium%3Demail%26fbclid%3DIwAR12345%26si%3Dabc999%26ref%3Dshare&h=AT0xyz";
  var SAMPLE_BATCH = [
    "https://example.com/post?id=42&utm_source=twitter&utm_campaign=launch&ref_src=twsrc",
    "https://l.instagram.com/?u=https%3A%2F%2Fshop.example.org%2Fitem%3Fsku%3D77%26igshid%3Dxyz123%26gclid%3Dabc",
    "https://bit.ly/3example?utm_source=sms",
    "javascript:alert('blocked')",
    "not a valid url"
  ].join("\n");

  var state = {
    mode: "single",
    rules: { strip: [], keep: [] },
    allowUnwrap: true,
    restoredKeys: {} // keyed by "index:name=value" for the current single URL input
  };

  var lastSingleInput = "";
  var lastSingleResult = null;
  var els = {};
  var copyTimers = {};

  function safeGet(k) {
    try { return window.localStorage.getItem(k); } catch (_) { return null; }
  }

  function safeSet(k, v) {
    try { window.localStorage.setItem(k, v); } catch (_) {}
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function saveState() {
    safeSet(KEYS.rules, JSON.stringify(state.rules));
    safeSet(KEYS.mode, state.mode);
  }

  function loadState() {
    var savedMode = safeGet(KEYS.mode);
    if (savedMode === "single" || savedMode === "batch") state.mode = savedMode;
    try {
      var rawRules = safeGet(KEYS.rules);
      if (rawRules) {
        var parsed = JSON.parse(rawRules);
        state.rules = {
          strip: Array.isArray(parsed.strip) ? parsed.strip.filter(function (x) { return typeof x === "string" && x.trim(); }) : [],
          keep: Array.isArray(parsed.keep) ? parsed.keep.filter(function (x) { return typeof x === "string" && x.trim(); }) : []
        };
      }
    } catch (_) {}
  }

  function matchesRule(paramLower, rule) {
    var r = rule.trim().toLowerCase();
    if (!r) return false;
    if (r.endsWith("*")) {
      return paramLower.indexOf(r.slice(0, -1)) === 0;
    }
    return paramLower === r;
  }

  function shouldStripParam(name) {
    var lower = name.toLowerCase();
    // Custom keep overrides everything
    for (var k = 0; k < state.rules.keep.length; k++) {
      if (matchesRule(lower, state.rules.keep[k])) return false;
    }
    // Custom strip rules
    for (var s = 0; s < state.rules.strip.length; s++) {
      if (matchesRule(lower, state.rules.strip[s])) return true;
    }
    // Built-in prefixes & exact matches
    for (var p = 0; p < BUILTIN_PREFIXES.length; p++) {
      if (lower.indexOf(BUILTIN_PREFIXES[p]) === 0) return true;
    }
    return BUILTIN_EXACT.indexOf(lower) !== -1;
  }

  function isSafeHttpUrl(urlObj) {
    return Boolean(urlObj && (urlObj.protocol === "http:" || urlObj.protocol === "https:"));
  }

  function tryParseHttpUrl(str) {
    if (!str || typeof str !== "string") return null;
    var trimmed = str.trim();
    if (!/^https?:\/\//i.test(trimmed)) return null;
    try {
      var u = new URL(trimmed);
      return isSafeHttpUrl(u) ? u : null;
    } catch (_) {
      return null;
    }
  }

  function tryUnwrapRedirect(urlObj) {
    for (var i = 0; i < REDIRECT_PARAMS.length; i++) {
      var key = REDIRECT_PARAMS[i];
      if (!urlObj.searchParams.has(key)) continue;
      var rawVal = urlObj.searchParams.get(key);
      var candidate = tryParseHttpUrl(rawVal);
      if (candidate) {
        return { param: key, target: candidate };
      }
      // Handle single-layer URI encoded value if URLSearchParams left it encoded
      try {
        var decoded = decodeURIComponent(rawVal);
        var decodedCandidate = tryParseHttpUrl(decoded);
        if (decodedCandidate) {
          return { param: key, target: decodedCandidate };
        }
      } catch (_) {}
    }
    return null;
  }

  function cleanSingleUrl(raw, options) {
    var opts = options || {};
    var allowUnwrap = opts.allowUnwrap !== false;
    var restoredKeys = opts.restoredKeys || {};
    var trimmed = String(raw || "").trim();

    if (!trimmed) return { status: "empty", original: "" };

    var parsed;
    try {
      parsed = new URL(trimmed);
    } catch (_) {
      return {
        status: "invalid",
        original: trimmed,
        message: "Malformed URL — include a valid scheme like https://"
      };
    }

    if (!isSafeHttpUrl(parsed)) {
      return {
        status: "blocked",
        original: trimmed,
        scheme: parsed.protocol,
        message: 'Blocked unsafe scheme "' + parsed.protocol + '". Only http:// and https:// links are allowed.'
      };
    }

    // Safe recursive redirect unwrap (up to 3 hops)
    var current = parsed;
    var unwrappedFrom = [];
    if (allowUnwrap) {
      for (var hop = 0; hop < 3; hop++) {
        var found = tryUnwrapRedirect(current);
        if (!found) break;
        unwrappedFrom.push({ host: current.hostname, param: found.param });
        current = found.target;
      }
    }

    // Check if an unwrap is available even when disabled (for UI toggle)
    var unwrapAvailable = tryUnwrapRedirect(parsed);

    var removed = [];
    var kept = [];
    var rebuilt = new URL(current.toString());
    var newParams = new URLSearchParams();

    var idx = 0;
    current.searchParams.forEach(function (val, key) {
      var token = idx + ":" + key + "=" + val;
      var strip = shouldStripParam(key);
      var restored = Boolean(restoredKeys[token]);
      if (strip && !restored) {
        removed.push({ key: key, value: val, token: token, restored: false });
      } else {
        newParams.append(key, val);
        if (strip && restored) {
          removed.push({ key: key, value: val, token: token, restored: true });
        } else {
          kept.push({ key: key, value: val });
        }
      }
      idx += 1;
    });

    rebuilt.search = newParams.toString();
    var cleanStr = rebuilt.toString();
    var hostLower = rebuilt.hostname.toLowerCase();
    var isShortener = Boolean(SHORTENER_HOSTS[hostLower]);

    return {
      status: "ok",
      original: trimmed,
      cleanUrl: cleanStr,
      host: rebuilt.hostname,
      changed: cleanStr !== trimmed,
      removed: removed,
      removedCount: removed.filter(function (r) { return !r.restored; }).length,
      restoredCount: removed.filter(function (r) { return r.restored; }).length,
      kept: kept,
      unwrappedFrom: unwrappedFrom,
      unwrapAvailable: Boolean(unwrapAvailable),
      isShortener: isShortener
    };
  }

  function flashButton(labelEl, tempText, origText, key) {
    labelEl.textContent = tempText;
    window.clearTimeout(copyTimers[key]);
    copyTimers[key] = window.setTimeout(function () {
      labelEl.textContent = origText;
    }, 1700);
  }

  function copyText(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onDone, function () { fallbackCopy(text, onDone); });
    } else {
      fallbackCopy(text, onDone);
    }
  }

  function fallbackCopy(text, onDone) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (_) {}
    document.body.removeChild(ta);
    onDone();
  }

  function updateMarkdownPreview() {
    if (!lastSingleResult || lastSingleResult.status !== "ok") {
      els.mdPreview.value = "";
      return;
    }
    var title = els.mdTitle.value.trim() || lastSingleResult.host || "Link";
    var escapedTitle = title.replace(/\[/g, "\\[").replace(/\]/g, "\\]");
    els.mdPreview.value = "[" + escapedTitle + "](" + lastSingleResult.cleanUrl + ")";
  }

  function renderSingle() {
    var raw = els.singleInput.value;
    if (raw !== lastSingleInput) {
      lastSingleInput = raw;
      state.restoredKeys = {};
      state.allowUnwrap = true;
    }

    var res = cleanSingleUrl(raw, {
      allowUnwrap: state.allowUnwrap,
      restoredKeys: state.restoredKeys
    });
    lastSingleResult = res;

    if (res.status === "empty") {
      els.singleAlert.hidden = true;
      els.singleResult.hidden = true;
      return;
    }

    if (res.status === "blocked" || res.status === "invalid") {
      els.singleResult.hidden = true;
      els.openLink.hidden = true;
      els.openLink.setAttribute("href", "about:blank");
      els.singleAlert.hidden = false;
      els.singleAlert.className = "alert " + (res.status === "blocked" ? "alert--danger" : "alert--warn");
      els.singleAlert.textContent = res.message;
      return;
    }

    // Valid http/https URL
    els.singleAlert.hidden = true;
    els.singleResult.hidden = false;
    els.cleanOutput.textContent = res.cleanUrl;

    // Safe Open Link (strictly http/https checked above)
    els.openLink.hidden = false;
    els.openLink.setAttribute("href", res.cleanUrl);

    // Web Share button shown only when supported
    els.shareBtn.hidden = !(navigator.share && typeof navigator.share === "function");

    // Badges
    var badges = [];
    if (res.removedCount > 0) {
      badges.push('<span class="uc-badge uc-badge--good">−' + res.removedCount + ' stripped</span>');
    } else if (!res.changed) {
      badges.push('<span class="uc-badge uc-badge--info">Already clean</span>');
    }
    if (res.unwrappedFrom.length > 0) {
      badges.push('<span class="uc-badge uc-badge--info">Unwrapped redirect</span>');
    }
    if (res.restoredCount > 0) {
      badges.push('<span class="uc-badge uc-badge--warn">' + res.restoredCount + ' restored</span>');
    }
    if (res.isShortener) {
      badges.push('<span class="uc-badge uc-badge--warn">Shortener (not expanded)</span>');
    }
    els.resultBadges.innerHTML = badges.join("");

    // Unwrap toggle bar
    if (res.unwrapAvailable) {
      els.unwrapBar.hidden = false;
      if (state.allowUnwrap && res.unwrappedFrom.length > 0) {
        var hopText = res.unwrappedFrom.map(function (h) { return h.host + " (?" + h.param + "=)"; }).join(" → ");
        els.unwrapDesc.textContent = "Unwrapped redirect from " + hopText;
        els.unwrapToggle.textContent = "Keep wrapper URL";
      } else {
        els.unwrapDesc.textContent = "Redirect wrapper detected — currently keeping original host.";
        els.unwrapToggle.textContent = "Unwrap redirect";
      }
    } else {
      els.unwrapBar.hidden = true;
    }

    // Diff pills
    if (res.removed.length > 0) {
      els.removedPills.innerHTML = res.removed.map(function (p) {
        var displayVal = p.value.length > 36 ? p.value.slice(0, 36) + "…" : p.value;
        var cls = p.restored ? "param-pill param-pill--restored" : "param-pill param-pill--removed";
        var actionLabel = p.restored ? "Re-strip " : "Restore ";
        return '<button type="button" class="' + cls + '" data-toggle-param="' + esc(p.token) + '" title="' + esc(actionLabel + p.key) + '">' +
          esc(p.key + (displayVal ? "=" + displayVal : "")) +
        '</button>';
      }).join("");
    } else {
      els.removedPills.innerHTML = '<span class="param-pill--empty">No tracking parameters removed.</span>';
    }

    if (res.kept.length > 0) {
      els.keptPills.innerHTML = res.kept.map(function (p) {
        var displayVal = p.value.length > 36 ? p.value.slice(0, 36) + "…" : p.value;
        return '<span class="param-pill param-pill--kept">' + esc(p.key + (displayVal ? "=" + displayVal : "")) + '</span>';
      }).join("");
    } else {
      els.keptPills.innerHTML = '<span class="param-pill--empty">No query parameters kept.</span>';
    }

    updateMarkdownPreview();
  }

  function renderBatch() {
    var lines = els.batchInput.value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length === 0) {
      els.batchStats.textContent = "0 URLs";
      els.batchResults.innerHTML = "";
      els.batchCopyBtn.disabled = true;
      els.batchMdBtn.disabled = true;
      return;
    }

    var results = lines.map(function (line) {
      return cleanSingleUrl(line, { allowUnwrap: true });
    });

    var okCount = 0;
    var strippedTotal = 0;
    var badCount = 0;

    results.forEach(function (r) {
      if (r.status === "ok") {
        okCount += 1;
        strippedTotal += r.removedCount;
      } else {
        badCount += 1;
      }
    });

    els.batchStats.textContent = okCount + " clean · −" + strippedTotal + " params" + (badCount > 0 ? " · " + badCount + " blocked/invalid" : "");
    els.batchCopyBtn.disabled = okCount === 0;
    els.batchMdBtn.disabled = okCount === 0;

    els.batchResults.innerHTML = results.map(function (r) {
      if (r.status === "blocked" || r.status === "invalid") {
        return (
          '<div class="batch-row ' + (r.status === "blocked" ? "batch-row--danger" : "batch-row--warn") + '">' +
            '<div class="batch-row__top">' +
              '<span class="uc-badge ' + (r.status === "blocked" ? "uc-badge--danger" : "uc-badge--warn") + '">' + (r.status === "blocked" ? "Blocked scheme" : "Invalid URL") + '</span>' +
            '</div>' +
            '<div class="batch-row__orig">' + esc(r.original) + '</div>' +
            '<div class="muted-note">' + esc(r.message) + '</div>' +
          '</div>'
        );
      }

      var badgeParts = [];
      if (r.removedCount > 0) badgeParts.push('<span class="uc-badge uc-badge--good">−' + r.removedCount + '</span>');
      if (r.unwrappedFrom.length > 0) badgeParts.push('<span class="uc-badge uc-badge--info">Unwrapped</span>');
      if (r.isShortener) badgeParts.push('<span class="uc-badge uc-badge--warn">Shortener</span>');
      if (badgeParts.length === 0) badgeParts.push('<span class="uc-badge uc-badge--info">Clean</span>');

      return (
        '<div class="batch-row">' +
          '<div class="batch-row__top">' +
            '<div class="uc-badges">' + badgeParts.join("") + '</div>' +
            '<button type="button" class="mini-btn" data-batch-copy="' + esc(r.cleanUrl) + '">Copy</button>' +
          '</div>' +
          '<div class="batch-row__url">' + esc(r.cleanUrl) + '</div>' +
          (r.changed ? '<div class="batch-row__orig">was: ' + esc(r.original) + '</div>' : '') +
        '</div>'
      );
    }).join("");
  }

  function renderRules() {
    els.stripEmpty.hidden = state.rules.strip.length > 0;
    els.keepEmpty.hidden = state.rules.keep.length > 0;

    els.stripList.innerHTML = state.rules.strip.map(function (r) {
      return '<span class="rule-pill">' + esc(r) +
        '<button type="button" class="rule-pill__del" data-del-rule="strip" data-rule-val="' + esc(r) + '" aria-label="Remove strip rule ' + esc(r) + '">&times;</button></span>';
    }).join("");

    els.keepList.innerHTML = state.rules.keep.map(function (r) {
      return '<span class="rule-pill">' + esc(r) +
        '<button type="button" class="rule-pill__del" data-del-rule="keep" data-rule-val="' + esc(r) + '" aria-label="Remove keep rule ' + esc(r) + '">&times;</button></span>';
    }).join("");

    var builtinLabels = BUILTIN_PREFIXES.map(function (p) { return p + "*"; }).concat(BUILTIN_EXACT);
    els.builtinSummary.textContent = builtinLabels.join(", ");
  }

  function setMode(mode) {
    state.mode = mode === "batch" ? "batch" : "single";
    saveState();

    var isSingle = state.mode === "single";
    els.tabSingle.setAttribute("aria-selected", isSingle ? "true" : "false");
    els.tabBatch.setAttribute("aria-selected", isSingle ? "false" : "true");
    els.panelSingle.hidden = !isSingle;
    els.panelBatch.hidden = isSingle;
  }

  function bindEvents() {
    els.tabSingle.addEventListener("click", function () { setMode("single"); });
    els.tabBatch.addEventListener("click", function () { setMode("batch"); });

    els.singleInput.addEventListener("input", renderSingle);
    els.sampleSingle.addEventListener("click", function () {
      els.singleInput.value = SAMPLE_SINGLE;
      lastSingleInput = "";
      renderSingle();
    });
    els.clearSingle.addEventListener("click", function () {
      els.singleInput.value = "";
      els.mdTitle.value = "";
      lastSingleInput = "";
      state.restoredKeys = {};
      renderSingle();
      els.singleInput.focus();
    });

    els.unwrapToggle.addEventListener("click", function () {
      state.allowUnwrap = !state.allowUnwrap;
      state.restoredKeys = {};
      renderSingle();
    });

    els.removedPills.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-toggle-param]");
      if (!btn) return;
      var token = btn.getAttribute("data-toggle-param");
      if (state.restoredKeys[token]) {
        delete state.restoredKeys[token];
      } else {
        state.restoredKeys[token] = true;
      }
      renderSingle();
    });

    els.mdTitle.addEventListener("input", updateMarkdownPreview);

    els.copyBtn.addEventListener("click", function () {
      if (!lastSingleResult || lastSingleResult.status !== "ok") return;
      copyText(lastSingleResult.cleanUrl, function () {
        flashButton(els.copyLabel, "Copied!", "Copy clean URL", "single");
      });
    });

    els.mdBtn.addEventListener("click", function () {
      if (!els.mdPreview.value) return;
      copyText(els.mdPreview.value, function () {
        flashButton(els.mdBtn, "Copied Markdown!", "Copy Markdown", "md");
      });
    });

    els.shareBtn.addEventListener("click", function () {
      if (!lastSingleResult || lastSingleResult.status !== "ok" || !navigator.share) return;
      navigator.share({
        title: els.mdTitle.value.trim() || lastSingleResult.host,
        url: lastSingleResult.cleanUrl
      }).catch(function () {});
    });

    // Batch mode
    els.batchInput.addEventListener("input", renderBatch);
    els.sampleBatch.addEventListener("click", function () {
      els.batchInput.value = SAMPLE_BATCH;
      renderBatch();
    });
    els.clearBatch.addEventListener("click", function () {
      els.batchInput.value = "";
      renderBatch();
      els.batchInput.focus();
    });

    els.batchResults.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-batch-copy]");
      if (!btn) return;
      copyText(btn.getAttribute("data-batch-copy"), function () {
        var old = btn.textContent;
        btn.textContent = "Copied!";
        window.setTimeout(function () { btn.textContent = old; }, 1400);
      });
    });

    els.batchCopyBtn.addEventListener("click", function () {
      var cleanLines = els.batchInput.value.split(/\r?\n/)
        .map(function (l) { return cleanSingleUrl(l.trim(), { allowUnwrap: true }); })
        .filter(function (r) { return r.status === "ok"; })
        .map(function (r) { return r.cleanUrl; });
      if (cleanLines.length === 0) return;
      copyText(cleanLines.join("\n"), function () {
        flashButton(els.batchCopyLabel, "Copied!", "Copy clean lines", "batch");
      });
    });

    els.batchMdBtn.addEventListener("click", function () {
      var mdLines = els.batchInput.value.split(/\r?\n/)
        .map(function (l) { return cleanSingleUrl(l.trim(), { allowUnwrap: true }); })
        .filter(function (r) { return r.status === "ok"; })
        .map(function (r) { return "- [" + r.host + "](" + r.cleanUrl + ")"; });
      if (mdLines.length === 0) return;
      copyText(mdLines.join("\n"), function () {
        flashButton(els.batchMdBtn, "Copied Markdown!", "Copy as Markdown list", "batchMd");
      });
    });

    // Rules
    function addRule(kind, inputEl) {
      var val = inputEl.value.trim().toLowerCase();
      if (!val) return;
      val = val.replace(/[?&=\s]+/g, "");
      if (!val) return;
      if (state.rules[kind].indexOf(val) === -1) {
        state.rules[kind].push(val);
        saveState();
        renderRules();
        renderSingle();
        renderBatch();
      }
      inputEl.value = "";
    }

    els.addStripForm.addEventListener("submit", function (e) {
      e.preventDefault();
      addRule("strip", els.stripInput);
    });
    els.addKeepForm.addEventListener("submit", function (e) {
      e.preventDefault();
      addRule("keep", els.keepInput);
    });

    document.addEventListener("click", function (e) {
      var del = e.target.closest("[data-del-rule]");
      if (!del) return;
      var kind = del.getAttribute("data-del-rule");
      var val = del.getAttribute("data-rule-val");
      state.rules[kind] = state.rules[kind].filter(function (r) { return r !== val; });
      saveState();
      renderRules();
      renderSingle();
      renderBatch();
    });

    els.resetRulesBtn.addEventListener("click", function () {
      state.rules = { strip: [], keep: [] };
      saveState();
      renderRules();
      renderSingle();
      renderBatch();
    });
  }

  function init() {
    els = {
      tabSingle: document.getElementById("uc-tab-single"),
      tabBatch: document.getElementById("uc-tab-batch"),
      panelSingle: document.getElementById("uc-panel-single"),
      panelBatch: document.getElementById("uc-panel-batch"),
      singleInput: document.getElementById("uc-single-input"),
      sampleSingle: document.getElementById("uc-sample-single"),
      clearSingle: document.getElementById("uc-clear-single"),
      singleAlert: document.getElementById("uc-single-alert"),
      singleResult: document.getElementById("uc-single-result"),
      resultBadges: document.getElementById("uc-result-badges"),
      cleanOutput: document.getElementById("uc-clean-output"),
      copyBtn: document.getElementById("uc-copy-btn"),
      copyLabel: document.getElementById("uc-copy-label"),
      openLink: document.getElementById("uc-open-link"),
      shareBtn: document.getElementById("uc-share-btn"),
      mdBtn: document.getElementById("uc-md-toggle"),
      unwrapBar: document.getElementById("uc-unwrap-bar"),
      unwrapDesc: document.getElementById("uc-unwrap-desc"),
      unwrapToggle: document.getElementById("uc-unwrap-toggle"),
      mdTitle: document.getElementById("uc-md-title"),
      mdPreview: document.getElementById("uc-md-preview"),
      removedPills: document.getElementById("uc-removed-pills"),
      keptPills: document.getElementById("uc-kept-pills"),
      batchInput: document.getElementById("uc-batch-input"),
      sampleBatch: document.getElementById("uc-sample-batch"),
      clearBatch: document.getElementById("uc-clear-batch"),
      batchStats: document.getElementById("uc-batch-stats"),
      batchCopyBtn: document.getElementById("uc-batch-copy-btn"),
      batchCopyLabel: document.getElementById("uc-batch-copy-label"),
      batchMdBtn: document.getElementById("uc-batch-md-btn"),
      batchResults: document.getElementById("uc-batch-results"),
      addStripForm: document.getElementById("uc-add-strip-form"),
      stripInput: document.getElementById("uc-strip-input"),
      stripList: document.getElementById("uc-strip-list"),
      stripEmpty: document.getElementById("uc-strip-empty"),
      addKeepForm: document.getElementById("uc-add-keep-form"),
      keepInput: document.getElementById("uc-keep-input"),
      keepList: document.getElementById("uc-keep-list"),
      keepEmpty: document.getElementById("uc-keep-empty"),
      resetRulesBtn: document.getElementById("uc-reset-rules-btn"),
      builtinSummary: document.getElementById("uc-builtin-summary")
    };

    loadState();
    renderRules();
    setMode(state.mode);
    bindEvents();
    renderSingle();
    renderBatch();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
