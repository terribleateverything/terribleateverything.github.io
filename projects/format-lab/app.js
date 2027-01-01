/* Format Lab — Prettify, Minify, Data Convert, Encode & Transform
 * localStorage namespace: tae_format_lab_*
 * All rendering escapes untrusted text strictly.
 */
(function () {
  var KEYS = {
    prefs: "tae_format_lab_prefs"
  };

  var SAMPLES = {
    format: {
      json: '{"site":"terribleateverything","phase":3,"tools":["scratchpad","diff","format-lab"],"meta":{"offline":true,"emoji":"🚀"}}',
      html: '<!DOCTYPE html><html><head><title>Demo</title></head><body><div class="card"><h1>Hello</h1><p>World</p></div></body></html>',
      css: '.card{display:flex;gap:12px;padding:16px;border-radius:12px;color:#fff;background:#141028}.card:hover{opacity:.9}',
      js: 'function add(a,b){if(a>0){return a+b;}return b;}const total=add(2,3);console.log(total);',
      sql: 'select u.id, u.name, count(o.id) as orders from users u left join orders o on o.user_id = u.id where u.active = 1 group by u.id, u.name order by orders desc limit 10;'
    },
    convert: {
      json: JSON.stringify([
        { name: "Alex", city: "Seattle, WA", note: 'Likes "coffee"\n& code' },
        { name: "Sam", city: "Austin, TX", note: "Builds stuff" },
        { name: "Jordan", city: "London, UK", note: "Night owl" }
      ], null, 2),
      csv: 'name,city,note\nAlex,"Seattle, WA","Likes ""coffee""\n& code"\nSam,"Austin, TX",Builds stuff\nJordan,"London, UK",Night owl',
      md: '| name | city | note |\n| --- | --- | --- |\n| Alex | Seattle, WA | Likes coffee |\n| Sam | Austin, TX | Builds stuff |\n| Jordan | London, UK | Night owl |'
    },
    encode: {
      base64: "Hello galaxy! 🚀✨ UTF-8 works!",
      url: "https://example.com/search?q=coffee & cake&emoji=🚀",
      html: '<div class="x">5 < 10 & "safe"</div>',
      hex: "hi 🚀",
      binary: "TAE"
    },
    transform: {
      text: "hello world_example\nanother-line example\nhello world_example\n  Third Line Here  "
    }
  };

  var state = {
    mode: "format"
  };

  var els = {};
  var toastTimer = null;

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

  /* ---------- JSON Error Position Helper ---------- */

  function formatJsonError(err, source) {
    var msg = err && err.message ? err.message : "Invalid JSON";
    if (/line\s+\d+/i.test(msg)) {
      return "JSON error: " + msg;
    }
    var posMatch = msg.match(/position\s+(\d+)/i);
    if (posMatch) {
      var pos = Number(posMatch[1]);
      var before = source.slice(0, pos);
      var lines = before.split(/\r?\n/);
      var line = lines.length;
      var col = lines[lines.length - 1].length + 1;
      return "JSON syntax error at line " + line + ", column " + col + ": " + msg;
    }
    return "JSON syntax error: " + msg;
  }

  /* ---------- Format / Minify ---------- */

  function getIndent() {
    var v = els.fmtIndent.value;
    if (v === "tab") return "\t";
    return Number(v) === 4 ? "    " : "  ";
  }

  function formatHtml(src, indent) {
    var tokens = src.replace(/>\s+</g, "><").trim().split(/(<[^>]+>)/g).filter(Boolean);
    var out = [];
    var depth = 0;
    var voidRe = /^<(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr|!DOCTYPE|!--)/i;
    tokens.forEach(function (tok) {
      var t = tok.trim();
      if (!t) return;
      if (/^<\//.test(t)) {
        depth = Math.max(0, depth - 1);
        out.push(indent.repeat(depth) + t);
      } else if (/^<[^!].*\/>$/.test(t) || voidRe.test(t)) {
        out.push(indent.repeat(depth) + t);
      } else if (/^<[a-zA-Z]/.test(t)) {
        out.push(indent.repeat(depth) + t);
        depth += 1;
      } else {
        out.push(indent.repeat(depth) + t);
      }
    });
    return out.join("\n");
  }

  function formatCss(src, indent) {
    var cleaned = src.replace(/\s+/g, " ").trim();
    var out = "";
    var depth = 0;
    for (var i = 0; i < cleaned.length; i++) {
      var ch = cleaned[i];
      if (ch === "{") {
        depth += 1;
        out += " {\n" + indent.repeat(depth);
      } else if (ch === "}") {
        depth = Math.max(0, depth - 1);
        out = out.trimEnd() + "\n" + indent.repeat(depth) + "}\n\n" + indent.repeat(depth);
      } else if (ch === ";") {
        out += ";\n" + indent.repeat(depth);
      } else {
        out += ch;
      }
    }
    return out.replace(/\n{3,}/g, "\n\n").trim();
  }

  function formatJs(src, indent) {
    var out = "";
    var depth = 0;
    var inStr = "";
    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      var prev = src[i - 1];
      if (inStr) {
        out += ch;
        if (ch === inStr && prev !== "\\") inStr = "";
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        inStr = ch;
        out += ch;
        continue;
      }
      if (ch === "{") {
        depth += 1;
        out = out.trimEnd() + " {\n" + indent.repeat(depth);
      } else if (ch === "}") {
        depth = Math.max(0, depth - 1);
        out = out.trimEnd() + "\n" + indent.repeat(depth) + "}";
        var next = src[i + 1];
        if (next && next !== ";" && next !== "," && next !== ")" && next !== "\n") {
          out += "\n" + indent.repeat(depth);
        }
      } else if (ch === ";") {
        out += ";\n" + indent.repeat(depth);
      } else {
        out += ch;
      }
    }
    return out.split("\n").map(function (ln) { return ln.trimEnd(); }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  function formatSql(src) {
    var s = src.replace(/\s+/g, " ").trim();
    var kw = /\b(SELECT|FROM|WHERE|LEFT JOIN|RIGHT JOIN|INNER JOIN|OUTER JOIN|JOIN|ON|GROUP BY|ORDER BY|HAVING|LIMIT|OFFSET|INSERT INTO|VALUES|UPDATE|SET|DELETE FROM|UNION|AND|OR)\b/gi;
    return s.replace(kw, function (m) {
      var up = m.toUpperCase();
      if (up === "AND" || up === "OR") return "\n  " + up;
      return "\n" + up;
    }).replace(/^\n+/, "");
  }

  function runFormat(src) {
    var lang = els.fmtLang.value;
    var action = els.fmtAction.value;
    var indent = getIndent();

    if (lang === "json") {
      var parsed;
      try {
        parsed = JSON.parse(src);
      } catch (err) {
        throw new Error(formatJsonError(err, src));
      }
      return action === "minify" ? JSON.stringify(parsed) : JSON.stringify(parsed, null, indent);
    }

    if (action === "minify") {
      if (lang === "html") return src.replace(/<!--[\s\S]*?-->/g, "").replace(/>\s+</g, "><").replace(/\s+/g, " ").trim();
      if (lang === "css") return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{};:,>])\s*/g, "$1").replace(/;}/g, "}").trim();
      if (lang === "js") return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s+/g, " ").replace(/\s*([{};,:()=+\-*/<>])\s*/g, "$1").trim();
      if (lang === "sql") return src.replace(/--[^\n]*/g, "").replace(/\s+/g, " ").trim();
    }

    if (lang === "html") return formatHtml(src, indent);
    if (lang === "css") return formatCss(src, indent);
    if (lang === "js") return formatJs(src, indent);
    if (lang === "sql") return formatSql(src);
    return src;
  }

  /* ---------- RFC-4180 CSV <-> JSON <-> Markdown Table ---------- */

  function parseCsv(text) {
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;
    var i = 0;

    while (i < text.length) {
      var ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          }
          inQuotes = false;
          i += 1;
          continue;
        }
        field += ch;
        i += 1;
      } else {
        if (ch === '"') {
          inQuotes = true;
          i += 1;
        } else if (ch === ",") {
          row.push(field);
          field = "";
          i += 1;
        } else if (ch === "\r" && text[i + 1] === "\n") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
          i += 2;
        } else if (ch === "\n" || ch === "\r") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
          i += 1;
        } else {
          field += ch;
          i += 1;
        }
      }
    }
    if (inQuotes) throw new Error("CSV error: unclosed quote.");
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter(function (r) { return r.some(function (c) { return c.length > 0; }); });
  }

  function toCsvCell(val) {
    var s = val == null ? "" : (typeof val === "object" ? JSON.stringify(val) : String(val));
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function objectsToTable(arr) {
    if (!Array.isArray(arr) || arr.length === 0) {
      throw new Error("Expected a non-empty JSON array of objects.");
    }
    var headers = [];
    var seen = {};
    arr.forEach(function (item) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        Object.keys(item).forEach(function (k) {
          if (!seen[k]) { seen[k] = true; headers.push(k); }
        });
      }
    });
    if (headers.length === 0) {
      throw new Error("JSON array items must be objects (e.g. [{\"name\":\"Alex\"}]).");
    }
    var rows = arr.map(function (item) {
      return headers.map(function (h) {
        var v = item && item[h];
        return v == null ? "" : (typeof v === "object" ? JSON.stringify(v) : String(v));
      });
    });
    return { headers: headers, rows: rows };
  }

  function parseMarkdownTable(src) {
    var lines = src.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length < 2) throw new Error("Markdown table needs at least a header row and separator row.");
    var splitRow = function (line) {
      return line.replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim().replace(/\\\|/g, "|"); });
    };
    var headers = splitRow(lines[0]);
    if (!/^[\s:|-]+$/.test(lines[1].replace(/\|/g, ""))) {
      throw new Error("Second line must be a Markdown separator (e.g. | --- | --- |).");
    }
    var rows = lines.slice(2).map(function (line) {
      var cols = splitRow(line);
      return headers.map(function (_, idx) { return cols[idx] != null ? cols[idx] : ""; });
    });
    return { headers: headers, rows: rows };
  }

  function runConvert(src) {
    var from = els.convFrom.value;
    var to = els.convTo.value;
    var table;

    if (from === "json") {
      var parsed;
      try { parsed = JSON.parse(src); } catch (err) { throw new Error(formatJsonError(err, src)); }
      table = objectsToTable(parsed);
    } else if (from === "csv") {
      var csvRows = parseCsv(src);
      if (csvRows.length < 1) throw new Error("CSV appears empty.");
      table = {
        headers: csvRows[0],
        rows: csvRows.slice(1).map(function (r) {
          return csvRows[0].map(function (_, idx) { return r[idx] != null ? r[idx] : ""; });
        })
      };
    } else {
      table = parseMarkdownTable(src);
    }

    renderTablePreview(table);

    if (to === "json") {
      var objs = table.rows.map(function (r) {
        var o = {};
        table.headers.forEach(function (h, idx) { o[h] = r[idx] != null ? r[idx] : ""; });
        return o;
      });
      return JSON.stringify(objs, null, 2);
    }
    if (to === "csv") {
      var out = [table.headers.map(toCsvCell).join(",")];
      table.rows.forEach(function (r) { out.push(r.map(toCsvCell).join(",")); });
      return out.join("\n");
    }
    // Markdown table
    var escCell = function (s) { return String(s).replace(/\r?\n/g, " ").replace(/\|/g, "\\|"); };
    var mdLines = [
      "| " + table.headers.map(escCell).join(" | ") + " |",
      "| " + table.headers.map(function () { return "---"; }).join(" | ") + " |"
    ];
    table.rows.forEach(function (r) {
      mdLines.push("| " + r.map(escCell).join(" | ") + " |");
    });
    return mdLines.join("\n");
  }

  function renderTablePreview(table) {
    if (!table || table.headers.length === 0) {
      els.tableSection.hidden = true;
      return;
    }
    els.tableSection.hidden = false;
    els.tableMeta.textContent = table.rows.length + " rows × " + table.headers.length + " cols";
    var thead = "<thead><tr>" + table.headers.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr></thead>";
    var tbody = "<tbody>" + table.rows.slice(0, 100).map(function (r) {
      return "<tr>" + table.headers.map(function (_, idx) { return "<td>" + esc(r[idx] != null ? r[idx] : "") + "</td>"; }).join("") + "</tr>";
    }).join("") + "</tbody>";
    els.tableWrap.innerHTML = '<table class="fl-table">' + thead + tbody + "</table>";
  }

  /* ---------- UTF-8 Safe Encode / Decode ---------- */

  var encoder = new TextEncoder();
  var decoder = new TextDecoder("utf-8", { fatal: true });

  function bytesToBase64(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    var clean = b64.replace(/\s+/g, "");
    var bin = atob(clean);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function runEncode(src) {
    var codec = els.encCodec.value;
    var dir = els.encDir.value;

    if (codec === "base64") {
      if (dir === "encode") return bytesToBase64(encoder.encode(src));
      try { return decoder.decode(base64ToBytes(src)); } catch (_) { throw new Error("Invalid UTF-8 Base64 input."); }
    }

    if (codec === "url") {
      if (dir === "encode") return encodeURIComponent(src);
      try { return decodeURIComponent(src.replace(/\+/g, " ")); } catch (_) { throw new Error("Malformed percent-encoded URL string."); }
    }

    if (codec === "html") {
      if (dir === "encode") return esc(src);
      var ta = document.createElement("textarea");
      // Decode entities safely without executing HTML
      ta.innerHTML = src.replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return ta.value;
    }

    if (codec === "hex") {
      if (dir === "encode") {
        return Array.from(encoder.encode(src)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join(" ");
      }
      var hexClean = src.replace(/[^0-9a-fA-F]/g, "");
      if (hexClean.length % 2 !== 0) throw new Error("Hex string must have an even number of digits.");
      var hBytes = new Uint8Array(hexClean.length / 2);
      for (var i = 0; i < hBytes.length; i++) hBytes[i] = parseInt(hexClean.slice(i * 2, i * 2 + 2), 16);
      try { return decoder.decode(hBytes); } catch (_) { throw new Error("Decoded hex bytes are not valid UTF-8."); }
    }

    if (codec === "binary") {
      if (dir === "encode") {
        return Array.from(encoder.encode(src)).map(function (b) { return b.toString(2).padStart(8, "0"); }).join(" ");
      }
      var binClean = src.replace(/[^01]/g, "");
      if (binClean.length === 0 || binClean.length % 8 !== 0) throw new Error("Binary input must contain groups of 8 bits (0s and 1s).");
      var bBytes = new Uint8Array(binClean.length / 8);
      for (var j = 0; j < bBytes.length; j++) bBytes[j] = parseInt(binClean.slice(j * 8, j * 8 + 8), 2);
      try { return decoder.decode(bBytes); } catch (_) { throw new Error("Decoded binary bytes are not valid UTF-8."); }
    }

    return src;
  }

  /* ---------- Obfuscate / Transform ---------- */

  function splitWords(str) {
    return str
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .split(/[\s_-]+/)
      .filter(Boolean);
  }

  function runTransform(src) {
    var op = els.trOp.value;
    if (op === "hexEscape") {
      return Array.from(encoder.encode(src)).map(function (b) { return "\\x" + b.toString(16).padStart(2, "0"); }).join("");
    }
    if (op === "uniEscape") {
      var out = "";
      for (var i = 0; i < src.length; i++) {
        out += "\\u" + src.charCodeAt(i).toString(16).padStart(4, "0");
      }
      return out;
    }
    if (op === "b64Eval") {
      var b64 = bytesToBase64(encoder.encode(src));
      return "// Preview only — NOT encryption or security\neval(new TextDecoder().decode(Uint8Array.from(atob('" + b64 + "'), c => c.charCodeAt(0))));";
    }
    if (op === "stripWs") {
      return src.replace(/\s+/g, " ").trim();
    }
    if (op === "upper") return src.toUpperCase();
    if (op === "lower") return src.toLowerCase();
    if (op === "title") {
      return src.toLowerCase().replace(/\b([a-z])/g, function (m) { return m.toUpperCase(); });
    }
    if (op === "camel" || op === "snake" || op === "kebab") {
      return src.split(/\r?\n/).map(function (line) {
        var words = splitWords(line);
        if (words.length === 0) return "";
        if (op === "snake") return words.map(function (w) { return w.toLowerCase(); }).join("_");
        if (op === "kebab") return words.map(function (w) { return w.toLowerCase(); }).join("-");
        return words.map(function (w, idx) {
          var lw = w.toLowerCase();
          return idx === 0 ? lw : lw.charAt(0).toUpperCase() + lw.slice(1);
        }).join("");
      }).join("\n");
    }
    if (op === "sortLines") return src.split(/\r?\n/).sort(function (a, b) { return a.localeCompare(b); }).join("\n");
    if (op === "sortDesc") return src.split(/\r?\n/).sort(function (a, b) { return b.localeCompare(a); }).join("\n");
    if (op === "dedupe") {
      var seen = {};
      return src.split(/\r?\n/).filter(function (l) {
        if (seen[l]) return false;
        seen[l] = true;
        return true;
      }).join("\n");
    }
    if (op === "trimLines") return src.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).join("\n");
    return src;
  }

  /* ---------- Orchestration ---------- */

  function run() {
    var src = els.input.value;
    els.inMeta.textContent = src.length + " chars";
    els.error.hidden = true;
    els.tableSection.hidden = true;

    if (!src) {
      els.output.value = "";
      els.outMeta.textContent = "0 chars";
      return;
    }

    try {
      var res = "";
      if (state.mode === "format") res = runFormat(src);
      else if (state.mode === "convert") res = runConvert(src);
      else if (state.mode === "encode") res = runEncode(src);
      else res = runTransform(src);

      els.output.value = res;
      els.outMeta.textContent = res.length + " chars";
    } catch (err) {
      els.output.value = "";
      els.outMeta.textContent = "0 chars";
      els.error.hidden = false;
      els.error.textContent = err && err.message ? err.message : "Operation failed.";
    }
  }

  function setMode(mode) {
    state.mode = mode;
    safeSet(KEYS.prefs, JSON.stringify({ mode: mode }));

    document.querySelectorAll(".fl-tab[data-mode]").forEach(function (btn) {
      btn.setAttribute("aria-selected", btn.getAttribute("data-mode") === mode ? "true" : "false");
    });
    els.ctrlFormat.hidden = mode !== "format";
    els.ctrlConvert.hidden = mode !== "convert";
    els.ctrlEncode.hidden = mode !== "encode";
    els.ctrlTransform.hidden = mode !== "transform";
    els.obfuscateNote.hidden = mode !== "transform";
    run();
  }

  function loadSample() {
    if (state.mode === "format") {
      els.input.value = SAMPLES.format[els.fmtLang.value] || SAMPLES.format.json;
    } else if (state.mode === "convert") {
      els.input.value = SAMPLES.convert[els.convFrom.value] || SAMPLES.convert.json;
    } else if (state.mode === "encode") {
      els.encDir.value = "encode";
      els.input.value = SAMPLES.encode[els.encCodec.value] || SAMPLES.encode.base64;
    } else {
      els.input.value = SAMPLES.transform.text;
    }
    run();
    showToast("Loaded sample");
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast("Copied output"); }, function () { fallbackCopy(text); });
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
    try { document.execCommand("copy"); showToast("Copied output"); } catch (_) {}
    document.body.removeChild(ta);
  }

  function downloadOutput() {
    var text = els.output.value;
    if (!text) return;
    var ext = "txt";
    if (state.mode === "format") ext = els.fmtLang.value;
    else if (state.mode === "convert") ext = els.convTo.value;
    var blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "format-lab-output." + ext;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast("Downloaded format-lab-output." + ext);
  }

  function bindEvents() {
    document.querySelectorAll(".fl-tab[data-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () { setMode(btn.getAttribute("data-mode")); });
    });

    [els.fmtLang, els.fmtAction, els.fmtIndent, els.convFrom, els.convTo, els.encCodec, els.encDir, els.trOp].forEach(function (el) {
      el.addEventListener("change", run);
    });

    els.convSwap.addEventListener("click", function () {
      var tmp = els.convFrom.value;
      els.convFrom.value = els.convTo.value;
      els.convTo.value = tmp;
      if (els.output.value) {
        els.input.value = els.output.value;
      }
      run();
    });

    els.input.addEventListener("input", run);
    els.sampleBtn.addEventListener("click", loadSample);
    els.runBtn.addEventListener("click", run);
    els.clearBtn.addEventListener("click", function () {
      els.input.value = "";
      run();
      els.input.focus();
    });

    els.chainBtn.addEventListener("click", function () {
      if (!els.output.value) return;
      els.input.value = els.output.value;
      run();
      showToast("Moved output into input");
    });

    els.copyBtn.addEventListener("click", function () {
      if (!els.output.value) return;
      copyText(els.output.value);
    });

    els.downloadBtn.addEventListener("click", downloadOutput);
  }

  function init() {
    els = {
      obfuscateNote: document.getElementById("fl-obfuscate-note"),
      ctrlFormat: document.getElementById("fl-ctrl-format"),
      ctrlConvert: document.getElementById("fl-ctrl-convert"),
      ctrlEncode: document.getElementById("fl-ctrl-encode"),
      ctrlTransform: document.getElementById("fl-ctrl-transform"),
      fmtLang: document.getElementById("fl-fmt-lang"),
      fmtAction: document.getElementById("fl-fmt-action"),
      fmtIndent: document.getElementById("fl-fmt-indent"),
      convFrom: document.getElementById("fl-conv-from"),
      convTo: document.getElementById("fl-conv-to"),
      convSwap: document.getElementById("fl-conv-swap"),
      encCodec: document.getElementById("fl-enc-codec"),
      encDir: document.getElementById("fl-enc-dir"),
      trOp: document.getElementById("fl-tr-op"),
      sampleBtn: document.getElementById("fl-sample-btn"),
      runBtn: document.getElementById("fl-run-btn"),
      clearBtn: document.getElementById("fl-clear-btn"),
      error: document.getElementById("fl-error"),
      input: document.getElementById("fl-input"),
      output: document.getElementById("fl-output"),
      inMeta: document.getElementById("fl-in-meta"),
      outMeta: document.getElementById("fl-out-meta"),
      chainBtn: document.getElementById("fl-chain-btn"),
      copyBtn: document.getElementById("fl-copy-btn"),
      downloadBtn: document.getElementById("fl-download-btn"),
      tableSection: document.getElementById("fl-table-section"),
      tableMeta: document.getElementById("fl-table-meta"),
      tableWrap: document.getElementById("fl-table-wrap"),
      toast: document.getElementById("fl-toast")
    };

    try {
      var raw = safeGet(KEYS.prefs);
      if (raw) {
        var p = JSON.parse(raw);
        if (["format", "convert", "encode", "transform"].indexOf(p.mode) >= 0) state.mode = p.mode;
      }
    } catch (_) {}

    bindEvents();
    setMode(state.mode);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
