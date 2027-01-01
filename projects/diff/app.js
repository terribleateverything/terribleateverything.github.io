/* Diff Checker — Real line-level Myers/LCS diff + inline word highlights
 * localStorage namespace: tae_diff_*
 * Safe DOM rendering: all pasted HTML/SVG/scripts are strictly escaped.
 */
(function () {
  var KEYS = {
    state: "tae_diff_state",
    prefs: "tae_diff_prefs"
  };

  var MAX_LINES = 2500;
  var MAX_MATRIX_CELLS = 1600000;
  var CONTEXT_LINES = 3;

  var SAMPLE_ORIG = [
    "function greet(name) {",
    "  const msg = \"Hello, \" + name;",
    "  console.log(msg);",
    "  return msg;",
    "}",
    "",
    "const banner = \"<div>Safe literal HTML</div>\";",
    "const users = ['Alex', 'Sam', 'Jordan'];",
    "users.forEach(u => greet(u));"
  ].join("\n");

  var SAMPLE_MOD = [
    "// Updated greeting helper",
    "function greet(name, punctuation = '!') {",
    "  const msg = `Hello, ${name}${punctuation}`;",
    "  console.log(msg);",
    "  return msg.trim();",
    "}",
    "",
    "const banner = \"<script>alert('never runs')</script>\";",
    "const users = ['Alex', 'Sam', 'Jordan', 'Taylor'];",
    "for (const user of users) {",
    "  greet(user);",
    "}"
  ].join("\n");

  var prefs = {
    view: window.innerWidth <= 820 ? "unified" : "split",
    ignoreWhitespace: false,
    ignoreCase: false,
    collapse: false
  };

  var expandedFolds = {};
  var changeRowIndexes = [];
  var activeChangeIdx = -1;
  var lastOps = [];
  var lastPatch = "";
  var toastTimer = null;
  var saveTimer = null;
  var els = {};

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

  function loadState() {
    try {
      var rawP = safeGet(KEYS.prefs);
      if (rawP) {
        var p = JSON.parse(rawP);
        if (p.view === "split" || p.view === "unified") prefs.view = p.view;
        if (typeof p.ignoreWhitespace === "boolean") prefs.ignoreWhitespace = p.ignoreWhitespace;
        if (typeof p.ignoreCase === "boolean") prefs.ignoreCase = p.ignoreCase;
        if (typeof p.collapse === "boolean") prefs.collapse = p.collapse;
      }
    } catch (_) {}
    try {
      var rawS = safeGet(KEYS.state);
      if (rawS) {
        var s = JSON.parse(rawS);
        if (typeof s.orig === "string") els.original.value = s.orig;
        if (typeof s.mod === "string") els.modified.value = s.mod;
      }
    } catch (_) {}
  }

  function saveStateDebounced() {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(function () {
      safeSet(KEYS.prefs, JSON.stringify(prefs));
      safeSet(KEYS.state, JSON.stringify({
        orig: els.original.value.slice(0, 150000),
        mod: els.modified.value.slice(0, 150000)
      }));
    }, 240);
  }

  function normalizeLine(line) {
    var s = line;
    if (prefs.ignoreWhitespace) {
      s = s.replace(/\s+/g, " ").trim();
    }
    if (prefs.ignoreCase) {
      s = s.toLowerCase();
    }
    return s;
  }

  /* ---------- Line-level LCS Diff with Common Prefix/Suffix Trimming ---------- */

  function computeLineDiff(origLines, modLines) {
    var normA = origLines.map(normalizeLine);
    var normB = modLines.map(normalizeLine);
    var n = normA.length;
    var m = normB.length;
    var warning = "";

    // Trim shared prefix
    var prefix = 0;
    while (prefix < n && prefix < m && normA[prefix] === normB[prefix]) {
      prefix += 1;
    }

    // Trim shared suffix
    var suffix = 0;
    while (
      suffix < n - prefix &&
      suffix < m - prefix &&
      normA[n - 1 - suffix] === normB[m - 1 - suffix]
    ) {
      suffix += 1;
    }

    var ops = [];
    for (var i = 0; i < prefix; i++) {
      ops.push({ type: "eq", oldNum: i + 1, newNum: i + 1, oldText: origLines[i], newText: modLines[i] });
    }

    var midA = n - prefix - suffix;
    var midB = m - prefix - suffix;

    if (midA === 0 && midB === 0) {
      // Nothing changed in middle
    } else if (midA * midB > MAX_MATRIX_CELLS || n > MAX_LINES || m > MAX_LINES) {
      warning = "Large input detected — using simplified block diff for the middle section to keep the tab responsive.";
      for (var d = 0; d < midA; d++) {
        ops.push({ type: "del", oldNum: prefix + d + 1, newNum: null, oldText: origLines[prefix + d], newText: "" });
      }
      for (var a = 0; a < midB; a++) {
        ops.push({ type: "add", oldNum: null, newNum: prefix + a + 1, oldText: "", newText: modLines[prefix + a] });
      }
    } else {
      // Standard DP LCS matrix on trimmed middle section (Uint32Array for memory & speed)
      var stride = midB + 1;
      var dp = new Uint32Array((midA + 1) * stride);
      for (var r = midA - 1; r >= 0; r--) {
        for (var c = midB - 1; c >= 0; c--) {
          if (normA[prefix + r] === normB[prefix + c]) {
            dp[r * stride + c] = dp[(r + 1) * stride + (c + 1)] + 1;
          } else {
            var down = dp[(r + 1) * stride + c];
            var right = dp[r * stride + (c + 1)];
            dp[r * stride + c] = down >= right ? down : right;
          }
        }
      }

      var ri = 0;
      var ci = 0;
      while (ri < midA && ci < midB) {
        if (normA[prefix + ri] === normB[prefix + ci]) {
          ops.push({
            type: "eq",
            oldNum: prefix + ri + 1,
            newNum: prefix + ci + 1,
            oldText: origLines[prefix + ri],
            newText: modLines[prefix + ci]
          });
          ri += 1;
          ci += 1;
        } else if (dp[(ri + 1) * stride + ci] >= dp[ri * stride + (ci + 1)]) {
          ops.push({
            type: "del",
            oldNum: prefix + ri + 1,
            newNum: null,
            oldText: origLines[prefix + ri],
            newText: ""
          });
          ri += 1;
        } else {
          ops.push({
            type: "add",
            oldNum: null,
            newNum: prefix + ci + 1,
            oldText: "",
            newText: modLines[prefix + ci]
          });
          ci += 1;
        }
      }
      while (ri < midA) {
        ops.push({ type: "del", oldNum: prefix + ri + 1, newNum: null, oldText: origLines[prefix + ri], newText: "" });
        ri += 1;
      }
      while (ci < midB) {
        ops.push({ type: "add", oldNum: null, newNum: prefix + ci + 1, oldText: "", newText: modLines[prefix + ci] });
        ci += 1;
      }
    }

    for (var s = 0; s < suffix; s++) {
      var oi = n - suffix + s;
      var mi = m - suffix + s;
      ops.push({ type: "eq", oldNum: oi + 1, newNum: mi + 1, oldText: origLines[oi], newText: modLines[mi] });
    }

    return { ops: ops, warning: warning };
  }

  /* ---------- Inline Word-level Diff for Paired Changed Lines ---------- */

  function tokenizeWords(line) {
    return line.match(/[A-Za-z0-9_]+|\s+|[^\sA-Za-z0-9_]/g) || [];
  }

  function diffInline(oldStr, newStr) {
    if (oldStr.length > 600 || newStr.length > 600) {
      return { oldHtml: esc(oldStr), newHtml: esc(newStr) };
    }
    var a = tokenizeWords(oldStr);
    var b = tokenizeWords(newStr);
    var n = a.length;
    var m = b.length;
    if (n * m > 120000) {
      return { oldHtml: esc(oldStr), newHtml: esc(newStr) };
    }

    var eqTok = function (x, y) {
      if (prefs.ignoreCase) return x.toLowerCase() === y.toLowerCase();
      return x === y;
    };

    var stride = m + 1;
    var dp = new Uint16Array((n + 1) * stride);
    for (var i = n - 1; i >= 0; i--) {
      for (var j = m - 1; j >= 0; j--) {
        if (eqTok(a[i], b[j])) {
          dp[i * stride + j] = dp[(i + 1) * stride + (j + 1)] + 1;
        } else {
          var d = dp[(i + 1) * stride + j];
          var r = dp[i * stride + (j + 1)];
          dp[i * stride + j] = d >= r ? d : r;
        }
      }
    }

    var outOld = [];
    var outNew = [];
    var ii = 0;
    var jj = 0;
    while (ii < n && jj < m) {
      if (eqTok(a[ii], b[jj])) {
        outOld.push(esc(a[ii]));
        outNew.push(esc(b[jj]));
        ii += 1;
        jj += 1;
      } else if (dp[(ii + 1) * stride + jj] >= dp[ii * stride + (jj + 1)]) {
        outOld.push('<span class="df-word-del">' + esc(a[ii]) + "</span>");
        ii += 1;
      } else {
        outNew.push('<span class="df-word-add">' + esc(b[jj]) + "</span>");
        jj += 1;
      }
    }
    while (ii < n) {
      outOld.push('<span class="df-word-del">' + esc(a[ii]) + "</span>");
      ii += 1;
    }
    while (jj < m) {
      outNew.push('<span class="df-word-add">' + esc(b[jj]) + "</span>");
      jj += 1;
    }
    return { oldHtml: outOld.join(""), newHtml: outNew.join("") };
  }

  /* Pair consecutive del/add blocks into display rows with inline highlights */
  function buildDisplayRows(ops) {
    var rows = [];
    var added = 0;
    var removed = 0;
    var changed = 0;

    var i = 0;
    while (i < ops.length) {
      if (ops[i].type === "eq") {
        rows.push({ kind: "eq", oldOp: ops[i], newOp: ops[i] });
        i += 1;
        continue;
      }

      var dels = [];
      var adds = [];
      while (i < ops.length && ops[i].type === "del") { dels.push(ops[i]); i += 1; }
      while (i < ops.length && ops[i].type === "add") { adds.push(ops[i]); i += 1; }

      var pairs = Math.max(dels.length, adds.length);
      var pairedCount = Math.min(dels.length, adds.length);
      changed += pairedCount;
      added += adds.length - pairedCount;
      removed += dels.length - pairedCount;

      for (var p = 0; p < pairs; p++) {
        var dOp = dels[p] || null;
        var aOp = adds[p] || null;
        var inline = (dOp && aOp) ? diffInline(dOp.oldText, aOp.newText) : null;
        rows.push({
          kind: dOp && aOp ? "chg" : (aOp ? "add" : "del"),
          oldOp: dOp,
          newOp: aOp,
          oldHtml: dOp ? (inline ? inline.oldHtml : esc(dOp.oldText)) : "",
          newHtml: aOp ? (inline ? inline.newHtml : esc(aOp.newText)) : ""
        });
      }
    }

    return { rows: rows, added: added, removed: removed, changed: changed };
  }

  function applyCollapse(rows) {
    if (!prefs.collapse) return rows.map(function (r, idx) { return { type: "row", row: r, idx: idx }; });
    var isChange = rows.map(function (r) { return r.kind !== "eq"; });
    var visible = rows.map(function () { return false; });

    for (var i = 0; i < rows.length; i++) {
      if (!isChange[i]) continue;
      for (var k = Math.max(0, i - CONTEXT_LINES); k <= Math.min(rows.length - 1, i + CONTEXT_LINES); k++) {
        visible[k] = true;
      }
    }

    var out = [];
    var j = 0;
    while (j < rows.length) {
      if (visible[j]) {
        out.push({ type: "row", row: rows[j], idx: j });
        j += 1;
      } else {
        var start = j;
        while (j < rows.length && !visible[j]) j += 1;
        var foldId = start + "-" + (j - 1);
        if (expandedFolds[foldId]) {
          for (var e = start; e < j; e++) {
            out.push({ type: "row", row: rows[e], idx: e });
          }
        } else {
          out.push({ type: "fold", foldId: foldId, count: j - start });
        }
      }
    }
    return out;
  }

  function buildUnifiedPatch(ops) {
    var out = ["--- a/original", "+++ b/modified"];
    var changedIdxs = [];
    for (var i = 0; i < ops.length; i++) {
      if (ops[i].type !== "eq") changedIdxs.push(i);
    }
    if (changedIdxs.length === 0) return out.join("\n") + "\n(no differences)";

    var hunks = [];
    changedIdxs.forEach(function (ci) {
      var s = Math.max(0, ci - 3);
      var e = Math.min(ops.length - 1, ci + 3);
      if (hunks.length > 0 && s <= hunks[hunks.length - 1].end + 1) {
        hunks[hunks.length - 1].end = e;
      } else {
        hunks.push({ start: s, end: e });
      }
    });

    hunks.forEach(function (h) {
      var slice = ops.slice(h.start, h.end + 1);
      var oldStart = 0, newStart = 0, oldCount = 0, newCount = 0;
      slice.forEach(function (op) {
        if (op.oldNum && !oldStart) oldStart = op.oldNum;
        if (op.newNum && !newStart) newStart = op.newNum;
        if (op.type !== "add") oldCount += 1;
        if (op.type !== "del") newCount += 1;
      });
      out.push("@@ -" + oldStart + "," + oldCount + " +" + newStart + "," + newCount + " @@");
      slice.forEach(function (op) {
        if (op.type === "eq") out.push(" " + op.oldText);
        else if (op.type === "del") out.push("-" + op.oldText);
        else out.push("+" + op.newText);
      });
    });

    return out.join("\n");
  }

  function render() {
    var origRaw = els.original.value;
    var modRaw = els.modified.value;

    els.viewSplit.setAttribute("aria-pressed", prefs.view === "split" ? "true" : "false");
    els.viewUnified.setAttribute("aria-pressed", prefs.view === "unified" ? "true" : "false");
    els.optWs.setAttribute("aria-pressed", prefs.ignoreWhitespace ? "true" : "false");
    els.optCase.setAttribute("aria-pressed", prefs.ignoreCase ? "true" : "false");
    els.optFold.setAttribute("aria-pressed", prefs.collapse ? "true" : "false");

    if (!origRaw && !modRaw) {
      els.empty.hidden = false;
      els.output.hidden = true;
      els.guardAlert.hidden = true;
      els.stats.innerHTML = "";
      els.prevChange.disabled = true;
      els.nextChange.disabled = true;
      lastOps = [];
      lastPatch = "";
      return;
    }

    var origLines = origRaw.replace(/\r\n?/g, "\n").split("\n");
    var modLines = modRaw.replace(/\r\n?/g, "\n").split("\n");

    var diffRes = computeLineDiff(origLines, modLines);
    lastOps = diffRes.ops;
    lastPatch = buildUnifiedPatch(lastOps);

    if (diffRes.warning) {
      els.guardAlert.hidden = false;
      els.guardAlert.textContent = diffRes.warning;
    } else {
      els.guardAlert.hidden = true;
    }

    var disp = buildDisplayRows(diffRes.ops);
    els.stats.innerHTML =
      '<span class="stat-add">+' + disp.added + " added</span>" +
      '<span class="stat-del">−' + disp.removed + " removed</span>" +
      '<span class="stat-chg">~' + disp.changed + " changed</span>";

    els.empty.hidden = true;
    els.output.hidden = false;

    if (disp.added === 0 && disp.removed === 0 && disp.changed === 0) {
      els.output.innerHTML = '<div class="df-same-banner">✓ Both panes match identically under the current comparison rules.</div>';
      changeRowIndexes = [];
      els.prevChange.disabled = true;
      els.nextChange.disabled = true;
      return;
    }

    var items = applyCollapse(disp.rows);
    changeRowIndexes = [];
    var html = ['<table class="df-table"><tbody>'];

    if (prefs.view === "split") {
      items.forEach(function (entry) {
        if (entry.type === "fold") {
          html.push('<tr class="df-fold-row"><td colspan="6"><button type="button" class="df-fold-btn" data-fold-id="' + esc(entry.foldId) + '">&#8943; Show ' + entry.count + ' unchanged lines</button></td></tr>');
          return;
        }
        var r = entry.row;
        var isChg = r.kind !== "eq";
        if (isChg) changeRowIndexes.push(entry.idx);
        var cls = isChg ? " df-change-anchor" : "";

        var leftCls = r.oldOp ? (r.kind === "eq" ? "" : "df-row--del") : "df-cell-empty";
        var rightCls = r.newOp ? (r.kind === "eq" ? "" : "df-row--add") : "df-cell-empty";

        html.push(
          '<tr class="' + cls + '" data-row-idx="' + entry.idx + '">' +
            '<td class="df-num ' + leftCls + '">' + (r.oldOp ? r.oldOp.oldNum : "") + '</td>' +
            '<td class="df-sig ' + leftCls + '">' + (r.oldOp && r.kind !== "eq" ? "−" : "") + '</td>' +
            '<td class="df-code df-split-divider ' + leftCls + '">' + (r.oldOp ? (r.kind === "eq" ? esc(r.oldOp.oldText) : r.oldHtml) : "") + '</td>' +
            '<td class="df-num ' + rightCls + '">' + (r.newOp ? r.newOp.newNum : "") + '</td>' +
            '<td class="df-sig ' + rightCls + '">' + (r.newOp && r.kind !== "eq" ? "+" : "") + '</td>' +
            '<td class="df-code ' + rightCls + '">' + (r.newOp ? (r.kind === "eq" ? esc(r.newOp.newText) : r.newHtml) : "") + '</td>' +
          '</tr>'
        );
      });
    } else {
      items.forEach(function (entry) {
        if (entry.type === "fold") {
          html.push('<tr class="df-fold-row"><td colspan="4"><button type="button" class="df-fold-btn" data-fold-id="' + esc(entry.foldId) + '">&#8943; Show ' + entry.count + ' unchanged lines</button></td></tr>');
          return;
        }
        var r = entry.row;
        if (r.kind === "eq") {
          html.push(
            '<tr data-row-idx="' + entry.idx + '">' +
              '<td class="df-num">' + r.oldOp.oldNum + '</td>' +
              '<td class="df-num">' + r.newOp.newNum + '</td>' +
              '<td class="df-sig"></td>' +
              '<td class="df-code">' + esc(r.oldOp.oldText) + '</td>' +
            '</tr>'
          );
        } else {
          changeRowIndexes.push(entry.idx);
          if (r.oldOp) {
            html.push(
              '<tr class="df-row--del df-change-anchor" data-row-idx="' + entry.idx + '">' +
                '<td class="df-num">' + r.oldOp.oldNum + '</td>' +
                '<td class="df-num"></td>' +
                '<td class="df-sig">−</td>' +
                '<td class="df-code">' + r.oldHtml + '</td>' +
              '</tr>'
            );
          }
          if (r.newOp) {
            html.push(
              '<tr class="df-row--add' + (r.oldOp ? "" : " df-change-anchor") + '" data-row-idx="' + entry.idx + '">' +
                '<td class="df-num"></td>' +
                '<td class="df-num">' + r.newOp.newNum + '</td>' +
                '<td class="df-sig">+</td>' +
                '<td class="df-code">' + r.newHtml + '</td>' +
              '</tr>'
            );
          }
        }
      });
    }

    html.push("</tbody></table>");
    els.output.innerHTML = html.join("");

    var hasChanges = changeRowIndexes.length > 0;
    els.prevChange.disabled = !hasChanges;
    els.nextChange.disabled = !hasChanges;
    activeChangeIdx = -1;
  }

  function jumpChange(delta) {
    if (changeRowIndexes.length === 0) return;
    if (activeChangeIdx === -1) {
      activeChangeIdx = delta > 0 ? 0 : changeRowIndexes.length - 1;
    } else {
      activeChangeIdx = (activeChangeIdx + delta + changeRowIndexes.length) % changeRowIndexes.length;
    }

    document.querySelectorAll(".df-row--active").forEach(function (el) { el.classList.remove("df-row--active"); });
    var rowIdx = changeRowIndexes[activeChangeIdx];
    var targets = els.output.querySelectorAll('tr[data-row-idx="' + rowIdx + '"]');
    targets.forEach(function (t) { t.classList.add("df-row--active"); });
    if (targets.length > 0) {
      targets[0].scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast(okMsg); }, function () { fallbackCopy(text, okMsg); });
    } else {
      fallbackCopy(text, okMsg);
    }
  }

  function fallbackCopy(text, okMsg) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); showToast(okMsg); } catch (_) { showToast("Copy failed"); }
    document.body.removeChild(ta);
  }

  function bindPaste(btn, target) {
    btn.addEventListener("click", function () {
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(function (txt) {
          target.value = txt;
          expandedFolds = {};
          render();
          saveStateDebounced();
          showToast("Pasted from clipboard");
        }, function () {
          target.focus();
          showToast("Press Ctrl/Cmd+V to paste");
        });
      } else {
        target.focus();
        showToast("Press Ctrl/Cmd+V to paste");
      }
    });
  }

  function bindFileLoader(btn, input, target) {
    btn.addEventListener("click", function () { input.click(); });
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      input.value = "";
      if (!file) return;
      if (file.size > 3 * 1024 * 1024) {
        showToast("File too large (max 3 MB)");
        return;
      }
      var r = new FileReader();
      r.onload = function () {
        target.value = String(r.result || "");
        expandedFolds = {};
        render();
        saveStateDebounced();
        showToast("Loaded " + file.name);
      };
      r.readAsText(file);
    });
  }

  function bindEvents() {
    var onEdit = function () {
      expandedFolds = {};
      render();
      saveStateDebounced();
    };
    els.original.addEventListener("input", onEdit);
    els.modified.addEventListener("input", onEdit);

    els.sampleBtn.addEventListener("click", function () {
      els.original.value = SAMPLE_ORIG;
      els.modified.value = SAMPLE_MOD;
      expandedFolds = {};
      render();
      saveStateDebounced();
      showToast("Loaded sample diff");
    });

    els.swapBtn.addEventListener("click", function () {
      var tmp = els.original.value;
      els.original.value = els.modified.value;
      els.modified.value = tmp;
      expandedFolds = {};
      render();
      saveStateDebounced();
      showToast("Swapped panes");
    });

    els.clearBtn.addEventListener("click", function () {
      els.original.value = "";
      els.modified.value = "";
      expandedFolds = {};
      render();
      saveStateDebounced();
    });

    els.clearOrig.addEventListener("click", function () { els.original.value = ""; onEdit(); });
    els.clearMod.addEventListener("click", function () { els.modified.value = ""; onEdit(); });

    bindPaste(els.pasteOrig, els.original);
    bindPaste(els.pasteMod, els.modified);
    bindFileLoader(els.fileOrigBtn, els.fileOrig, els.original);
    bindFileLoader(els.fileModBtn, els.fileMod, els.modified);

    els.viewSplit.addEventListener("click", function () { prefs.view = "split"; render(); saveStateDebounced(); });
    els.viewUnified.addEventListener("click", function () { prefs.view = "unified"; render(); saveStateDebounced(); });
    els.optWs.addEventListener("click", function () { prefs.ignoreWhitespace = !prefs.ignoreWhitespace; render(); saveStateDebounced(); });
    els.optCase.addEventListener("click", function () { prefs.ignoreCase = !prefs.ignoreCase; render(); saveStateDebounced(); });
    els.optFold.addEventListener("click", function () { prefs.collapse = !prefs.collapse; expandedFolds = {}; render(); saveStateDebounced(); });

    els.output.addEventListener("click", function (e) {
      var foldBtn = e.target.closest("[data-fold-id]");
      if (!foldBtn) return;
      expandedFolds[foldBtn.getAttribute("data-fold-id")] = true;
      render();
    });

    els.prevChange.addEventListener("click", function () { jumpChange(-1); });
    els.nextChange.addEventListener("click", function () { jumpChange(1); });

    els.copyPatch.addEventListener("click", function () {
      if (!lastPatch) return;
      copyText(lastPatch, "Unified patch copied");
    });

    els.downloadBtn.addEventListener("click", function () {
      if (!lastPatch) return;
      var blob = new Blob([lastPatch + "\n"], { type: "text/plain;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "changes.diff";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast("Downloaded changes.diff");
    });
  }

  function init() {
    els = {
      original: document.getElementById("df-original"),
      modified: document.getElementById("df-modified"),
      sampleBtn: document.getElementById("df-sample-btn"),
      swapBtn: document.getElementById("df-swap-btn"),
      clearBtn: document.getElementById("df-clear-btn"),
      pasteOrig: document.getElementById("df-paste-orig"),
      pasteMod: document.getElementById("df-paste-mod"),
      fileOrigBtn: document.getElementById("df-file-orig-btn"),
      fileOrig: document.getElementById("df-file-orig"),
      fileModBtn: document.getElementById("df-file-mod-btn"),
      fileMod: document.getElementById("df-file-mod"),
      clearOrig: document.getElementById("df-clear-orig"),
      clearMod: document.getElementById("df-clear-mod"),
      viewSplit: document.getElementById("df-view-split"),
      viewUnified: document.getElementById("df-view-unified"),
      optWs: document.getElementById("df-opt-ws"),
      optCase: document.getElementById("df-opt-case"),
      optFold: document.getElementById("df-opt-fold"),
      stats: document.getElementById("df-stats"),
      prevChange: document.getElementById("df-prev-change"),
      nextChange: document.getElementById("df-next-change"),
      copyPatch: document.getElementById("df-copy-patch"),
      downloadBtn: document.getElementById("df-download-btn"),
      guardAlert: document.getElementById("df-guard-alert"),
      empty: document.getElementById("df-empty"),
      output: document.getElementById("df-output"),
      toast: document.getElementById("df-toast")
    };

    loadState();
    bindEvents();
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
