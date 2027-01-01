/* Scratchpad — multi-tab Notepad & Code Editor
 * localStorage namespace: tae_scratchpad_*
 * Safe DOM handling: Markdown escapes all raw HTML BEFORE formatting and
 * blocks unsafe URL schemes (javascript:, data:, vbscript:, etc.).
 */
(function () {
  var KEYS = {
    workspace: "tae_scratchpad_workspace",
    prefs: "tae_scratchpad_prefs"
  };

  var MAX_UNDO = 60;
  var SNIPPETS = {
    date: function () { return new Date().toISOString().slice(0, 10); },
    timestamp: function () { return new Date().toISOString().replace("T", " ").slice(0, 19); },
    checklist: function () { return "- [ ] Task one\n- [ ] Task two\n- [x] Done item\n"; },
    table: function () { return "| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n"; },
    codeblock: function () { return "```js\nconsole.log('hello');\n```\n"; },
    jsfn: function () { return "function helper(value) {\n  return value;\n}\n"; },
    html5: function () { return "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\">\n  <title>Untitled</title>\n</head>\n<body>\n  \n</body>\n</html>\n"; }
  };

  var EXT_TO_LANG = {
    js: "js", mjs: "js", cjs: "js", ts: "js",
    html: "html", htm: "html", xml: "html",
    css: "css",
    py: "py",
    json: "json",
    sql: "sql",
    md: "md", markdown: "md"
  };

  var BRACKET_PAIRS = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'", "`": "`" };

  var state = {
    tabs: [],
    activeId: "",
    wrap: true,
    mono: false,
    showPreview: true,
    mobilePane: "edit"
  };

  var undoStacks = {};
  var redoStacks = {};
  var pendingDeleteId = "";
  var findMatches = [];
  var findIndex = -1;
  var toastTimer = null;
  var saveTimer = null;
  var els = {};

  function uid() {
    return "tab_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeRead(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }

  function safeWrite(key, value) {
    try {
      window.localStorage.setItem(key, value);
      els.quotaAlert.hidden = true;
      return true;
    } catch (err) {
      els.quotaAlert.hidden = false;
      els.quotaAlert.textContent = "Storage limit reached — export a backup or delete older tabs so you don't lose changes. (" + (err && err.name ? err.name : "quota error") + ")";
      els.saveStatus.textContent = "Storage full!";
      return false;
    }
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { els.toast.hidden = true; }, 2200);
  }

  function defaultTabs() {
    return [
      {
        id: uid(),
        title: "Welcome notes",
        mode: "notes",
        lang: "md",
        content:
          "# Welcome to Scratchpad\n\n" +
          "Everything saves **locally** inside your browser with zero accounts.\n\n" +
          "- [x] Unlimited multi-tab notes & code\n" +
          "- [x] Safe Markdown preview (HTML/scripts stay escaped)\n" +
          "- [ ] Export a JSON workspace backup anytime\n\n" +
          "```js\n// Switch a tab to Code mode for syntax highlighting\nconsole.log('ready');\n```\n",
        updatedAt: Date.now()
      },
      {
        id: uid(),
        title: "snippet.js",
        mode: "code",
        lang: "js",
        content:
          "// Try Tab / Shift+Tab indent & auto-closing brackets\n" +
          "function greet(name = 'world') {\n" +
          "  const count = 3;\n" +
          "  return `Hello, ${name}! (${count})`;\n" +
          "}\n\n" +
          "console.log(greet('galaxy'));\n",
        updatedAt: Date.now()
      }
    ];
  }

  function loadState() {
    var rawWs = safeRead(KEYS.workspace);
    if (rawWs) {
      try {
        var parsed = JSON.parse(rawWs);
        if (parsed && Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
          state.tabs = parsed.tabs.filter(isValidTab).map(normalizeTab);
          if (state.tabs.length > 0) {
            state.activeId = state.tabs.some(function (t) { return t.id === parsed.activeId; })
              ? parsed.activeId
              : state.tabs[0].id;
          }
        }
      } catch (_) {}
    }

    if (state.tabs.length === 0) {
      state.tabs = defaultTabs();
      state.activeId = state.tabs[0].id;
    }

    var rawPrefs = safeRead(KEYS.prefs);
    if (rawPrefs) {
      try {
        var prefs = JSON.parse(rawPrefs);
        if (typeof prefs.wrap === "boolean") state.wrap = prefs.wrap;
        if (typeof prefs.mono === "boolean") state.mono = prefs.mono;
        if (typeof prefs.showPreview === "boolean") state.showPreview = prefs.showPreview;
      } catch (_) {}
    }
  }

  function isValidTab(t) {
    return t && typeof t === "object" && typeof t.content === "string";
  }

  function normalizeTab(t) {
    return {
      id: typeof t.id === "string" && t.id ? t.id : uid(),
      title: typeof t.title === "string" && t.title.trim() ? t.title.slice(0, 60) : "Untitled",
      mode: t.mode === "code" ? "code" : "notes",
      lang: EXT_TO_LANG[t.lang] || (["js", "html", "css", "py", "json", "sql", "md"].indexOf(t.lang) >= 0 ? t.lang : "js"),
      content: String(t.content),
      updatedAt: Number.isFinite(t.updatedAt) ? t.updatedAt : Date.now()
    };
  }

  function getActiveTab() {
    for (var i = 0; i < state.tabs.length; i++) {
      if (state.tabs[i].id === state.activeId) return state.tabs[i];
    }
    return state.tabs[0];
  }

  function persistNow() {
    var ok1 = safeWrite(KEYS.workspace, JSON.stringify({
      version: 1,
      activeId: state.activeId,
      tabs: state.tabs
    }));
    var ok2 = safeWrite(KEYS.prefs, JSON.stringify({
      wrap: state.wrap,
      mono: state.mono,
      showPreview: state.showPreview
    }));
    if (ok1 && ok2) {
      els.saveStatus.textContent = "Saved " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
  }

  function schedulePersist() {
    els.saveStatus.textContent = "Saving…";
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(persistNow, 220);
  }

  function pushUndo(tabId, value) {
    if (!undoStacks[tabId]) undoStacks[tabId] = [];
    var stack = undoStacks[tabId];
    if (stack.length === 0 || stack[stack.length - 1] !== value) {
      stack.push(value);
      if (stack.length > MAX_UNDO) stack.shift();
      redoStacks[tabId] = [];
    }
  }

  /* ---------- Safe Markdown Renderer (Escapes ALL HTML First) ---------- */

  function sanitizeHref(rawUrl) {
    var u = rawUrl.trim();
    if (/^(https?:|mailto:)/i.test(u) || u.charAt(0) === "#") {
      return u;
    }
    return null;
  }

  function formatInlineMd(escapedText) {
    var codeSlots = [];
    var text = escapedText.replace(/`([^`]+)`/g, function (_, code) {
      var token = "\u0000CODE" + codeSlots.length + "\u0000";
      codeSlots.push("<code>" + code + "</code>");
      return token;
    });

    // Links: [label](url) — safe scheme check only, handles one level of nested parens
    text = text.replace(/\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g, function (_, label, url) {
      var unescapedUrl = url.replace(/&amp;/g, "&");
      var safe = sanitizeHref(unescapedUrl);
      if (!safe) return label + " (blocked link)";
      var isExternal = /^https?:/i.test(safe);
      return '<a href="' + esc(safe) + '"' + (isExternal ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + label + "</a>";
    });

    // Bold, italic, strikethrough
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    text = text.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");

    // Restore inline code
    text = text.replace(/\u0000CODE(\d+)\u0000/g, function (_, idx) {
      return codeSlots[Number(idx)] || "";
    });
    return text;
  }

  function renderMarkdown(raw) {
    if (!raw || !raw.trim()) {
      return '<p class="md-empty">Preview appears here as you type…</p>';
    }

    var lines = esc(raw).replace(/\r\n?/g, "\n").split("\n");
    var html = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];

      // Fenced code block
      var fence = line.match(/^```([\w-]*)\s*$/);
      if (fence) {
        var codeLines = [];
        i += 1;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i += 1;
        }
        i += 1;
        html.push('<pre><code>' + codeLines.join("\n") + "</code></pre>");
        continue;
      }

      // Blank line
      if (!line.trim()) {
        i += 1;
        continue;
      }

      // Heading
      var heading = line.match(/^(#{1,6})\s+(.+)$/);
      if (heading) {
        var lvl = heading[1].length;
        html.push("<h" + lvl + ">" + formatInlineMd(heading[2]) + "</h" + lvl + ">");
        i += 1;
        continue;
      }

      // Horizontal rule
      if (/^([-*_])\1{2,}\s*$/.test(line.trim())) {
        html.push("<hr>");
        i += 1;
        continue;
      }

      // Blockquote
      if (/^&gt;\s?/.test(line)) {
        var quoteLines = [];
        while (i < lines.length && /^&gt;\s?/.test(lines[i])) {
          quoteLines.push(formatInlineMd(lines[i].replace(/^&gt;\s?/, "")));
          i += 1;
        }
        html.push("<blockquote>" + quoteLines.join("<br>") + "</blockquote>");
        continue;
      }

      // GFM Table
      if (line.indexOf("|") !== -1 && i + 1 < lines.length && /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
        var parseRow = function (r) {
          return r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) {
            return c.trim();
          });
        };
        var headers = parseRow(line);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].indexOf("|") !== -1) {
          rows.push(parseRow(lines[i]));
          i += 1;
        }
        var tableHtml = "<table><thead><tr>" + headers.map(function (h) {
          return "<th>" + formatInlineMd(h) + "</th>";
        }).join("") + "</tr></thead><tbody>" + rows.map(function (row) {
          return "<tr>" + headers.map(function (_, colIdx) {
            return "<td>" + formatInlineMd(row[colIdx] || "") + "</td>";
          }).join("") + "</tr>";
        }).join("") + "</tbody></table>";
        html.push(tableHtml);
        continue;
      }

      // Unordered / Task list
      if (/^[-*+]\s+/.test(line)) {
        var ulItems = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i])) {
          var item = lines[i].replace(/^[-*+]\s+/, "");
          var task = item.match(/^\[([ xX])\]\s+(.*)$/);
          if (task) {
            var checked = task[1].toLowerCase() === "x" ? " checked" : "";
            ulItems.push('<li class="md-task"><input type="checkbox" disabled' + checked + ">" + formatInlineMd(task[2]) + "</li>");
          } else {
            ulItems.push("<li>" + formatInlineMd(item) + "</li>");
          }
          i += 1;
        }
        html.push("<ul>" + ulItems.join("") + "</ul>");
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(line)) {
        var olItems = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
          olItems.push("<li>" + formatInlineMd(lines[i].replace(/^\d+\.\s+/, "")) + "</li>");
          i += 1;
        }
        html.push("<ol>" + olItems.join("") + "</ol>");
        continue;
      }

      // Paragraph
      var pLines = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|&gt;\s?|[-*+]\s|\d+\.\s|([-*_])\1{2,}\s*$)/.test(lines[i])) {
        pLines.push(formatInlineMd(lines[i]));
        i += 1;
      }
      html.push("<p>" + pLines.join("<br>") + "</p>");
    }

    return html.join("\n");
  }

  /* ---------- Lightweight Safe Syntax Highlighter ---------- */

  var KEYWORDS = {
    js: /\b(const|let|var|function|return|if|else|for|while|switch|case|break|continue|class|extends|new|import|export|default|async|await|try|catch|finally|throw|typeof|instanceof|true|false|null|undefined|this|of|in)\b/g,
    py: /\b(def|class|return|if|elif|else|for|while|break|continue|import|from|as|with|try|except|finally|raise|pass|lambda|yield|True|False|None|and|or|not|in|is)\b/g,
    sql: /\b(SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|INNER|OUTER|ON|GROUP|BY|ORDER|ASC|DESC|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|DROP|ALTER|LIMIT|OFFSET|AS|AND|OR|NOT|NULL|DISTINCT|COUNT|SUM|AVG)\b/gi,
    css: /(@media|@keyframes|@import|!important)\b/g,
    json: /\b(true|false|null)\b/g
  };

  function highlightCode(raw, lang) {
    var code = esc(raw || "");
    if (!code) return "";

    var slots = [];
    function stash(cls, text) {
      var tok = "\u0001T" + slots.length + "\u0001";
      slots.push('<span class="' + cls + '">' + text + "</span>");
      return tok;
    }

    if (lang === "html") {
      code = code.replace(/(&lt;!--[\s\S]*?--&gt;)/g, function (m) { return stash("tok-com", m); });
      code = code.replace(/(&lt;\/?[a-zA-Z0-9-]+(?:\s[\s\S]*?)?\/?&gt;)/g, function (m) {
        var inner = m.replace(/(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g, function (s) { return stash("tok-str", s); });
        return stash("tok-tag", inner);
      });
    } else if (lang === "css") {
      code = code.replace(/(\/\*[\s\S]*?\*\/)/g, function (m) { return stash("tok-com", m); });
      code = code.replace(/(&quot;(?:\\.|[^&])*?&quot;|&#39;(?:\\.|[^&])*?&#39;)/g, function (m) { return stash("tok-str", m); });
      code = code.replace(/(--[a-zA-Z0-9-]+|[a-z-]+(?=\s*:))/g, function (m) { return stash("tok-tag", m); });
      code = code.replace(KEYWORDS.css, function (m) { return stash("tok-kw", m); });
      code = code.replace(/\b(\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|s|ms|deg)?)\b/g, function (m) { return stash("tok-num", m); });
    } else if (lang === "md") {
      code = code.replace(/^(#{1,6}\s.*)$/gm, function (m) { return stash("tok-kw", m); });
      code = code.replace(/(`[^`]+`)/g, function (m) { return stash("tok-str", m); });
    } else {
      // Comments first
      if (lang === "py") {
        code = code.replace(/(#[^\n]*)/g, function (m) { return stash("tok-com", m); });
      } else if (lang === "sql") {
        code = code.replace(/(--[^\n]*|\/\*[\s\S]*?\*\/)/g, function (m) { return stash("tok-com", m); });
      } else if (lang === "js") {
        code = code.replace(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/g, function (m) { return stash("tok-com", m); });
      }

      // Strings
      code = code.replace(/(`[\s\S]*?`|&quot;(?:\\.|[^&\\])*?&quot;|&#39;(?:\\.|[^&\\])*?&#39;)/g, function (m) {
        return stash("tok-str", m);
      });

      // JSON keys
      if (lang === "json") {
        code = code.replace(/(\u0001T\d+\u0001)(\s*:)/g, function (_, tok, colon) {
          var idx = Number(tok.match(/\d+/)[0]);
          slots[idx] = slots[idx].replace("tok-str", "tok-tag");
          return tok + colon;
        });
      }

      // Keywords & numbers
      if (KEYWORDS[lang]) {
        code = code.replace(KEYWORDS[lang], function (m) { return stash("tok-kw", m); });
      }
      code = code.replace(/\b(\d+(?:\.\d+)?)\b/g, function (m) { return stash("tok-num", m); });
      if (lang === "js" || lang === "py") {
        code = code.replace(/\b([a-zA-Z_][a-zA-Z0-9_]*)(?=\s*\()/g, function (m) { return stash("tok-fn", m); });
      }
    }

    // Restore nested placeholders safely (loop twice for HTML tags holding strings)
    for (var pass = 0; pass < 3; pass++) {
      code = code.replace(/\u0001T(\d+)\u0001/g, function (_, idx) {
        return slots[Number(idx)] || "";
      });
    }
    return code + (raw.endsWith("\n") ? " " : "");
  }

  /* ---------- UI Rendering ---------- */

  function updateStats(text) {
    var trimmed = text.trim();
    var words = trimmed ? trimmed.split(/\s+/).length : 0;
    var chars = text.length;
    var lines = text ? text.split(/\r?\n/).length : 1;
    var mins = Math.max(1, Math.ceil(words / 200));
    var readLabel = words === 0 ? "0 min read" : (words < 200 ? "<1 min read" : mins + " min read");
    els.stats.textContent = words + " words · " + chars + " chars · " + lines + (lines === 1 ? " line" : " lines") + " · " + readLabel;
  }

  function updateGutter(text) {
    var count = text ? text.split(/\r?\n/).length : 1;
    var nums = [];
    for (var i = 1; i <= count; i++) nums.push(i);
    els.gutter.textContent = nums.join("\n");
  }

  function syncScroll() {
    els.highlightLayer.scrollTop = els.textarea.scrollTop;
    els.highlightLayer.scrollLeft = els.textarea.scrollLeft;
    els.gutter.scrollTop = els.textarea.scrollTop;
  }

  function renderEditorSurface() {
    var tab = getActiveTab();
    var isCode = tab.mode === "code";

    var showPreview = !isCode && state.showPreview;

    els.stage.classList.toggle("sp-stage--code", isCode);
    els.stage.classList.toggle("sp-stage--notes", !isCode);
    els.stage.classList.toggle("sp-stage--no-preview", !isCode && !state.showPreview);
    els.stage.classList.toggle("sp-nowrap", !state.wrap);
    els.stage.setAttribute("data-mobile-pane", state.showPreview ? state.mobilePane : "edit");

    els.textarea.classList.toggle("sp-textarea--mono", isCode || state.mono);
    els.textarea.setAttribute("spellcheck", isCode ? "false" : "true");

    els.gutter.hidden = !isCode;
    els.highlightLayer.hidden = !isCode;
    els.langSelect.hidden = !isCode;
    els.langSelect.value = tab.lang;
    els.previewToggle.hidden = isCode;
    els.previewToggle.setAttribute("aria-pressed", showPreview ? "true" : "false");

    els.modeNotes.setAttribute("aria-pressed", isCode ? "false" : "true");
    els.modeCode.setAttribute("aria-pressed", isCode ? "true" : "false");
    els.wrapToggle.setAttribute("aria-pressed", state.wrap ? "true" : "false");
    els.monoToggle.setAttribute("aria-pressed", state.mono ? "true" : "false");

    els.mobilePanes.classList.toggle("is-visible", showPreview);
    els.paneEditBtn.setAttribute("aria-selected", state.mobilePane === "edit" ? "true" : "false");
    els.panePreviewBtn.setAttribute("aria-selected", state.mobilePane === "preview" ? "true" : "false");

    var content = tab.content;
    if (isCode) {
      updateGutter(content);
      els.highlightCode.innerHTML = highlightCode(content, tab.lang);
      syncScroll();
    } else if (showPreview) {
      els.previewContent.innerHTML = renderMarkdown(content);
    }

    updateStats(content);
  }

  function renderTabs() {
    var idx = state.tabs.findIndex(function (t) { return t.id === state.activeId; });
    els.tabs.innerHTML = state.tabs.map(function (t) {
      var active = t.id === state.activeId;
      var tag = t.mode === "code" ? t.lang : "md";
      return (
        '<button type="button" class="sp-tab" role="tab" aria-selected="' + (active ? "true" : "false") + '" data-tab-id="' + esc(t.id) + '">' +
          '<span class="sp-tab__name">' + esc(t.title) + '</span>' +
          '<span class="sp-tab__tag">' + esc(tag) + '</span>' +
        '</button>'
      );
    }).join("");

    els.moveLeft.disabled = idx <= 0;
    els.moveRight.disabled = idx === -1 || idx >= state.tabs.length - 1;
    els.delTab.disabled = state.tabs.length <= 1;
  }

  function renderActiveTab() {
    var tab = getActiveTab();
    els.tabTitle.value = tab.title;
    els.textarea.value = tab.content;
    els.exportExt.value = tab.mode === "code" ? (EXT_TO_LANG[tab.lang] ? tab.lang : "txt") : "md";
    renderTabs();
    renderEditorSurface();
    updateUndoButtons();
    if (!els.findBar.hidden) computeFindMatches();
  }

  function updateUndoButtons() {
    var tab = getActiveTab();
    var u = undoStacks[tab.id] || [];
    var r = redoStacks[tab.id] || [];
    els.undoBtn.disabled = u.length === 0;
    els.redoBtn.disabled = r.length === 0;
  }

  /* ---------- Find & Replace ---------- */

  function computeFindMatches() {
    var query = els.findInput.value;
    var text = els.textarea.value;
    findMatches = [];
    if (!query) {
      findIndex = -1;
      els.findCount.textContent = "0 matches";
      return;
    }

    var hay = els.caseToggle.getAttribute("aria-pressed") === "true" ? text : text.toLowerCase();
    var needle = els.caseToggle.getAttribute("aria-pressed") === "true" ? query : query.toLowerCase();
    var pos = 0;
    while (pos <= hay.length - needle.length) {
      var found = hay.indexOf(needle, pos);
      if (found === -1) break;
      findMatches.push({ start: found, end: found + needle.length });
      pos = found + Math.max(1, needle.length);
    }

    if (findMatches.length === 0) {
      findIndex = -1;
      els.findCount.textContent = "0 matches";
    } else {
      if (findIndex < 0 || findIndex >= findMatches.length) findIndex = 0;
      els.findCount.textContent = (findIndex + 1) + " / " + findMatches.length;
    }
  }

  function selectMatch(idx) {
    if (findMatches.length === 0) return;
    findIndex = (idx + findMatches.length) % findMatches.length;
    var m = findMatches[findIndex];
    els.textarea.focus();
    els.textarea.setSelectionRange(m.start, m.end);
    els.findCount.textContent = (findIndex + 1) + " / " + findMatches.length;
  }

  /* ---------- Helpers: Download & Copy ---------- */

  function downloadBlob(filename, text, mime) {
    var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { showToast("Copied to clipboard"); },
        function () { fallbackCopy(text); }
      );
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); showToast("Copied to clipboard"); } catch (_) { showToast("Copy failed"); }
    document.body.removeChild(ta);
  }

  function applyContentChange(newText, recordUndo) {
    var tab = getActiveTab();
    if (recordUndo) pushUndo(tab.id, tab.content);
    tab.content = newText;
    tab.updatedAt = Date.now();
    els.textarea.value = newText;
    renderEditorSurface();
    updateUndoButtons();
    schedulePersist();
  }

  function deleteTabImmediate(id) {
    if (state.tabs.length <= 1) return;
    var idx = state.tabs.findIndex(function (t) { return t.id === id; });
    if (idx === -1) return;
    state.tabs.splice(idx, 1);
    delete undoStacks[id];
    delete redoStacks[id];
    if (state.activeId === id) {
      state.activeId = state.tabs[Math.max(0, idx - 1)].id;
    }
    pendingDeleteId = "";
    els.delConfirm.hidden = true;
    renderActiveTab();
    persistNow();
    showToast("Tab deleted");
  }

  /* ---------- Event Wiring ---------- */

  function bindEvents() {
    els.tabs.addEventListener("click", function (e) {
      var btn = e.target.closest(".sp-tab[data-tab-id]");
      if (!btn) return;
      state.activeId = btn.getAttribute("data-tab-id");
      els.delConfirm.hidden = true;
      renderActiveTab();
      persistNow();
    });

    els.newTabBtn.addEventListener("click", function () {
      var t = {
        id: uid(),
        title: "Note " + (state.tabs.length + 1),
        mode: "notes",
        lang: "md",
        content: "",
        updatedAt: Date.now()
      };
      state.tabs.push(t);
      state.activeId = t.id;
      state.mobilePane = "edit";
      renderActiveTab();
      persistNow();
      els.textarea.focus();
      showToast("Created new tab");
    });

    els.tabTitle.addEventListener("input", function () {
      var tab = getActiveTab();
      tab.title = els.tabTitle.value || "Untitled";
      tab.updatedAt = Date.now();
      renderTabs();
      schedulePersist();
    });

    els.moveLeft.addEventListener("click", function () {
      var idx = state.tabs.findIndex(function (t) { return t.id === state.activeId; });
      if (idx <= 0) return;
      var tmp = state.tabs[idx - 1];
      state.tabs[idx - 1] = state.tabs[idx];
      state.tabs[idx] = tmp;
      renderTabs();
      persistNow();
    });

    els.moveRight.addEventListener("click", function () {
      var idx = state.tabs.findIndex(function (t) { return t.id === state.activeId; });
      if (idx === -1 || idx >= state.tabs.length - 1) return;
      var tmp = state.tabs[idx + 1];
      state.tabs[idx + 1] = state.tabs[idx];
      state.tabs[idx] = tmp;
      renderTabs();
      persistNow();
    });

    els.dupTab.addEventListener("click", function () {
      var tab = getActiveTab();
      var idx = state.tabs.findIndex(function (t) { return t.id === tab.id; });
      var copy = {
        id: uid(),
        title: (tab.title + " copy").slice(0, 60),
        mode: tab.mode,
        lang: tab.lang,
        content: tab.content,
        updatedAt: Date.now()
      };
      state.tabs.splice(idx + 1, 0, copy);
      state.activeId = copy.id;
      renderActiveTab();
      persistNow();
      showToast("Duplicated tab");
    });

    els.delTab.addEventListener("click", function () {
      if (state.tabs.length <= 1) return;
      var tab = getActiveTab();
      if (!tab.content.trim()) {
        deleteTabImmediate(tab.id);
        return;
      }
      pendingDeleteId = tab.id;
      els.delConfirmText.textContent = 'Delete "' + tab.title + '"? This tab has content.';
      els.delConfirm.hidden = false;
    });

    els.delYes.addEventListener("click", function () {
      if (pendingDeleteId) deleteTabImmediate(pendingDeleteId);
    });
    els.delNo.addEventListener("click", function () {
      pendingDeleteId = "";
      els.delConfirm.hidden = true;
    });

    // Modes & toggles
    els.modeNotes.addEventListener("click", function () {
      var tab = getActiveTab();
      tab.mode = "notes";
      renderTabs();
      renderEditorSurface();
      persistNow();
    });

    els.modeCode.addEventListener("click", function () {
      var tab = getActiveTab();
      tab.mode = "code";
      renderTabs();
      renderEditorSurface();
      persistNow();
    });

    els.langSelect.addEventListener("change", function () {
      var tab = getActiveTab();
      tab.lang = els.langSelect.value;
      els.exportExt.value = tab.lang;
      renderTabs();
      renderEditorSurface();
      persistNow();
    });

    els.previewToggle.addEventListener("click", function () {
      state.showPreview = !state.showPreview;
      if (!state.showPreview) state.mobilePane = "edit";
      renderEditorSurface();
      persistNow();
      showToast(state.showPreview ? "Preview shown" : "Preview hidden");
    });

    els.wrapToggle.addEventListener("click", function () {
      state.wrap = !state.wrap;
      renderEditorSurface();
      persistNow();
    });

    els.monoToggle.addEventListener("click", function () {
      state.mono = !state.mono;
      renderEditorSurface();
      persistNow();
    });

    els.paneEditBtn.addEventListener("click", function () {
      state.mobilePane = "edit";
      renderEditorSurface();
    });

    els.panePreviewBtn.addEventListener("click", function () {
      state.mobilePane = "preview";
      renderEditorSurface();
    });

    // Textarea input, scroll, Tab indent & auto-close brackets
    var lastSnap = 0;
    els.textarea.addEventListener("input", function () {
      var tab = getActiveTab();
      var now = Date.now();
      if (now - lastSnap > 500) {
        pushUndo(tab.id, tab.content);
        lastSnap = now;
      }
      tab.content = els.textarea.value;
      tab.updatedAt = now;
      renderEditorSurface();
      updateUndoButtons();
      if (!els.findBar.hidden) computeFindMatches();
      schedulePersist();
    });

    els.textarea.addEventListener("scroll", syncScroll, { passive: true });

    els.textarea.addEventListener("keydown", function (e) {
      var tab = getActiveTab();
      var ta = els.textarea;
      var start = ta.selectionStart;
      var end = ta.selectionEnd;
      var val = ta.value;

      // Tab / Shift+Tab indent
      if (e.key === "Tab") {
        e.preventDefault();
        pushUndo(tab.id, val);
        if (start === end && !e.shiftKey) {
          var nextVal = val.slice(0, start) + "  " + val.slice(end);
          applyContentChange(nextVal, false);
          ta.setSelectionRange(start + 2, start + 2);
          return;
        }
        var lineStart = val.lastIndexOf("\n", start - 1) + 1;
        var lineEndIdx = val.indexOf("\n", end);
        if (lineEndIdx === -1) lineEndIdx = val.length;
        var block = val.slice(lineStart, lineEndIdx).split("\n");
        var deltaStart = 0;
        var deltaEnd = 0;
        var updated = block.map(function (ln, idx) {
          if (e.shiftKey) {
            if (ln.startsWith("  ")) {
              if (idx === 0) deltaStart = -2;
              deltaEnd -= 2;
              return ln.slice(2);
            }
            if (ln.startsWith("\t") || ln.startsWith(" ")) {
              if (idx === 0) deltaStart = -1;
              deltaEnd -= 1;
              return ln.slice(1);
            }
            return ln;
          }
          if (idx === 0) deltaStart = 2;
          deltaEnd += 2;
          return "  " + ln;
        }).join("\n");
        applyContentChange(val.slice(0, lineStart) + updated + val.slice(lineEndIdx), false);
        ta.setSelectionRange(Math.max(lineStart, start + deltaStart), Math.max(lineStart, end + deltaEnd));
        return;
      }

      // Auto-closing brackets & quotes in Code mode
      if (tab.mode === "code" && BRACKET_PAIRS[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var close = BRACKET_PAIRS[e.key];
        if (start !== end) {
          e.preventDefault();
          pushUndo(tab.id, val);
          var wrapped = val.slice(0, start) + e.key + val.slice(start, end) + close + val.slice(end);
          applyContentChange(wrapped, false);
          ta.setSelectionRange(start + 1, end + 1);
          return;
        }
        if (e.key === close && val.charAt(start) === close) {
          e.preventDefault();
          ta.setSelectionRange(start + 1, start + 1);
          return;
        }
        e.preventDefault();
        pushUndo(tab.id, val);
        var inserted = val.slice(0, start) + e.key + close + val.slice(end);
        applyContentChange(inserted, false);
        ta.setSelectionRange(start + 1, start + 1);
      }
    });

    // Undo / Redo
    els.undoBtn.addEventListener("click", function () {
      var tab = getActiveTab();
      var u = undoStacks[tab.id] || [];
      if (u.length === 0) return;
      if (!redoStacks[tab.id]) redoStacks[tab.id] = [];
      redoStacks[tab.id].push(tab.content);
      var prev = u.pop();
      tab.content = prev;
      tab.updatedAt = Date.now();
      els.textarea.value = prev;
      renderEditorSurface();
      updateUndoButtons();
      schedulePersist();
    });

    els.redoBtn.addEventListener("click", function () {
      var tab = getActiveTab();
      var r = redoStacks[tab.id] || [];
      if (r.length === 0) return;
      if (!undoStacks[tab.id]) undoStacks[tab.id] = [];
      undoStacks[tab.id].push(tab.content);
      var next = r.pop();
      tab.content = next;
      tab.updatedAt = Date.now();
      els.textarea.value = next;
      renderEditorSurface();
      updateUndoButtons();
      schedulePersist();
    });

    // Snippets
    els.snippetSelect.addEventListener("change", function () {
      var key = els.snippetSelect.value;
      els.snippetSelect.value = "";
      if (!key || !SNIPPETS[key]) return;
      var text = SNIPPETS[key]();
      var ta = els.textarea;
      var start = ta.selectionStart;
      var end = ta.selectionEnd;
      var next = ta.value.slice(0, start) + text + ta.value.slice(end);
      applyContentChange(next, true);
      ta.focus();
      ta.setSelectionRange(start + text.length, start + text.length);
      showToast("Inserted snippet");
    });

    // Find & Replace
    els.findToggle.addEventListener("click", function () {
      var opening = els.findBar.hidden;
      els.findBar.hidden = !opening;
      els.findToggle.setAttribute("aria-pressed", opening ? "true" : "false");
      if (opening) {
        computeFindMatches();
        els.findInput.focus();
      }
    });

    els.findClose.addEventListener("click", function () {
      els.findBar.hidden = true;
      els.findToggle.setAttribute("aria-pressed", "false");
    });

    els.findInput.addEventListener("input", computeFindMatches);
    els.caseToggle.addEventListener("click", function () {
      var cur = els.caseToggle.getAttribute("aria-pressed") === "true";
      els.caseToggle.setAttribute("aria-pressed", cur ? "false" : "true");
      computeFindMatches();
    });

    els.findNext.addEventListener("click", function () { selectMatch(findIndex + 1); });
    els.findPrev.addEventListener("click", function () { selectMatch(findIndex - 1); });

    els.replaceOne.addEventListener("click", function () {
      if (findMatches.length === 0) return;
      if (findIndex < 0) findIndex = 0;
      var m = findMatches[findIndex];
      var rep = els.replaceInput.value;
      var next = els.textarea.value.slice(0, m.start) + rep + els.textarea.value.slice(m.end);
      applyContentChange(next, true);
      computeFindMatches();
      showToast("Replaced 1 match");
    });

    els.replaceAll.addEventListener("click", function () {
      var query = els.findInput.value;
      if (!query || findMatches.length === 0) return;
      var count = findMatches.length;
      var flags = els.caseToggle.getAttribute("aria-pressed") === "true" ? "g" : "gi";
      var escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      var next = els.textarea.value.replace(new RegExp(escaped, flags), els.replaceInput.value);
      applyContentChange(next, true);
      computeFindMatches();
      showToast("Replaced " + count + (count === 1 ? " match" : " matches"));
    });

    // Keyboard shortcut Ctrl/Cmd+F opens find bar inside editor
    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        if (document.activeElement === els.textarea || !els.findBar.hidden) {
          e.preventDefault();
          els.findBar.hidden = false;
          els.findToggle.setAttribute("aria-pressed", "true");
          els.findInput.focus();
          els.findInput.select();
        }
      }
    });

    // Copy & Single Export
    els.copyBtn.addEventListener("click", function () {
      copyText(getActiveTab().content);
    });

    els.exportBtn.addEventListener("click", function () {
      var tab = getActiveTab();
      var ext = els.exportExt.value || "txt";
      var base = (tab.title || "note").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-|-$/g, "") || "note";
      var filename = base.endsWith("." + ext) ? base : base.replace(/\.[^.]+$/, "") + "." + ext;
      downloadBlob(filename, tab.content, "text/plain;charset=utf-8");
      showToast("Exported " + filename);
    });

    // Import single file into new tab
    els.importFileBtn.addEventListener("click", function () { els.importFileInput.click(); });
    els.importFileInput.addEventListener("change", function () {
      var file = els.importFileInput.files && els.importFileInput.files[0];
      els.importFileInput.value = "";
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        showToast("File too large (max 2 MB for localStorage)");
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var ext = (file.name.split(".").pop() || "").toLowerCase();
        var lang = EXT_TO_LANG[ext];
        var isCode = Boolean(lang && lang !== "md");
        var tab = {
          id: uid(),
          title: file.name.slice(0, 60),
          mode: isCode ? "code" : "notes",
          lang: lang || "js",
          content: String(reader.result || ""),
          updatedAt: Date.now()
        };
        state.tabs.push(tab);
        state.activeId = tab.id;
        renderActiveTab();
        persistNow();
        showToast("Imported " + file.name);
      };
      reader.onerror = function () { showToast("Could not read file"); };
      reader.readAsText(file);
    });

    // Full workspace JSON backup export / import
    els.backupExportBtn.addEventListener("click", function () {
      var payload = JSON.stringify({
        app: "terribleateverything-scratchpad",
        version: 1,
        exportedAt: new Date().toISOString(),
        activeId: state.activeId,
        tabs: state.tabs
      }, null, 2);
      var stamp = new Date().toISOString().slice(0, 10);
      downloadBlob("scratchpad-backup-" + stamp + ".json", payload, "application/json");
      showToast("Exported workspace backup");
    });

    els.backupImportBtn.addEventListener("click", function () { els.backupImportInput.click(); });
    els.backupImportInput.addEventListener("change", function () {
      var file = els.backupImportInput.files && els.backupImportInput.files[0];
      els.backupImportInput.value = "";
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(String(reader.result || ""));
          if (!data || !Array.isArray(data.tabs) || data.tabs.length === 0) {
            throw new Error("Backup JSON must contain a non-empty tabs array.");
          }
          var cleanTabs = data.tabs.filter(isValidTab).map(normalizeTab);
          if (cleanTabs.length === 0) {
            throw new Error("No valid tabs found in backup file.");
          }
          state.tabs = cleanTabs;
          state.activeId = cleanTabs.some(function (t) { return t.id === data.activeId; })
            ? data.activeId
            : cleanTabs[0].id;
          renderActiveTab();
          persistNow();
          showToast("Restored " + cleanTabs.length + " tabs from backup");
        } catch (err) {
          showToast("Invalid backup: " + (err && err.message ? err.message : "bad JSON"));
        }
      };
      reader.readAsText(file);
    });
  }

  function init() {
    els = {
      quotaAlert: document.getElementById("sp-quota-alert"),
      tabs: document.getElementById("sp-tabs"),
      newTabBtn: document.getElementById("sp-new-tab-btn"),
      tabTitle: document.getElementById("sp-tab-title"),
      moveLeft: document.getElementById("sp-move-left"),
      moveRight: document.getElementById("sp-move-right"),
      dupTab: document.getElementById("sp-dup-tab"),
      delTab: document.getElementById("sp-del-tab"),
      delConfirm: document.getElementById("sp-del-confirm"),
      delConfirmText: document.getElementById("sp-del-confirm-text"),
      delYes: document.getElementById("sp-del-yes"),
      delNo: document.getElementById("sp-del-no"),
      modeNotes: document.getElementById("sp-mode-notes"),
      modeCode: document.getElementById("sp-mode-code"),
      langSelect: document.getElementById("sp-lang-select"),
      previewToggle: document.getElementById("sp-preview-toggle"),
      findToggle: document.getElementById("sp-find-toggle"),
      wrapToggle: document.getElementById("sp-wrap-toggle"),
      monoToggle: document.getElementById("sp-mono-toggle"),
      undoBtn: document.getElementById("sp-undo-btn"),
      redoBtn: document.getElementById("sp-redo-btn"),
      snippetSelect: document.getElementById("sp-snippet-select"),
      exportExt: document.getElementById("sp-export-ext"),
      exportBtn: document.getElementById("sp-export-btn"),
      copyBtn: document.getElementById("sp-copy-btn"),
      importFileBtn: document.getElementById("sp-import-file-btn"),
      importFileInput: document.getElementById("sp-import-file-input"),
      backupExportBtn: document.getElementById("sp-backup-export-btn"),
      backupImportBtn: document.getElementById("sp-backup-import-btn"),
      backupImportInput: document.getElementById("sp-backup-import-input"),
      findBar: document.getElementById("sp-find-bar"),
      findInput: document.getElementById("sp-find-input"),
      replaceInput: document.getElementById("sp-replace-input"),
      caseToggle: document.getElementById("sp-case-toggle"),
      findCount: document.getElementById("sp-find-count"),
      findPrev: document.getElementById("sp-find-prev"),
      findNext: document.getElementById("sp-find-next"),
      replaceOne: document.getElementById("sp-replace-one"),
      replaceAll: document.getElementById("sp-replace-all"),
      findClose: document.getElementById("sp-find-close"),
      mobilePanes: document.getElementById("sp-mobile-panes"),
      paneEditBtn: document.getElementById("sp-pane-edit-btn"),
      panePreviewBtn: document.getElementById("sp-pane-preview-btn"),
      stage: document.getElementById("sp-stage"),
      gutter: document.getElementById("sp-gutter"),
      highlightLayer: document.getElementById("sp-highlight-layer"),
      highlightCode: document.getElementById("sp-highlight-code"),
      textarea: document.getElementById("sp-textarea"),
      previewContent: document.getElementById("sp-preview-content"),
      stats: document.getElementById("sp-stats"),
      saveStatus: document.getElementById("sp-save-status"),
      toast: document.getElementById("sp-toast")
    };

    loadState();
    bindEvents();
    renderActiveTab();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
