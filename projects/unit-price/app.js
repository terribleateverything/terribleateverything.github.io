/* Unit Price Showdown — plain vanilla JS, localStorage namespaced under tae_unit_price_* */
(function () {
  var KEYS = {
    items: "tae_unit_price_items",
    prefs: "tae_unit_price_prefs",
    benchmarks: "tae_unit_price_benchmarks"
  };

  // Base units: weight -> g, volume -> mL, count -> ct
  var UNITS = {
    mg:    { label: "mg",    category: "weight", factor: 0.001 },
    g:     { label: "g",     category: "weight", factor: 1 },
    "100g":{ label: "100 g", category: "weight", factor: 100, displayOnly: true },
    kg:    { label: "kg",    category: "weight", factor: 1000 },
    oz:    { label: "oz",    category: "weight", factor: 28.349523125 },
    lb:    { label: "lb",    category: "weight", factor: 453.59237 },

    mL:    { label: "mL",    category: "volume", factor: 1 },
    "100mL":{ label: "100 mL", category: "volume", factor: 100, displayOnly: true },
    L:     { label: "L",     category: "volume", factor: 1000 },
    tsp:   { label: "tsp",   category: "volume", factor: 4.92892159375 },
    tbsp:  { label: "tbsp",  category: "volume", factor: 14.78676478125 },
    floz:  { label: "fl oz", category: "volume", factor: 29.5735295625 },
    pt:    { label: "pt",    category: "volume", factor: 473.176473 },
    qt:    { label: "qt",    category: "volume", factor: 946.352946 },
    gal:   { label: "gal",   category: "volume", factor: 3785.411784 },

    ct:    { label: "ct",    category: "count",  factor: 1 },
    "12ct":{ label: "12 ct", category: "count",  factor: 12, displayOnly: true },
    "100ct":{ label: "100 ct", category: "count", factor: 100, displayOnly: true }
  };

  var CATEGORY_LABELS = {
    weight: "Weight",
    volume: "Volume",
    count: "Count"
  };

  var DEFAULT_DISPLAY_BY_CAT = {
    weight: "oz",
    volume: "floz",
    count: "ct"
  };

  var SAMPLE_ITEMS = [
    { name: "12-pack cans", price: "5.49", pack: "12", qty: "355", unit: "mL" },
    { name: "2-liter bottle", price: "2.29", pack: "1", qty: "2", unit: "L" },
    { name: "8-pack mini cans", price: "4.79", pack: "8", qty: "7.5", unit: "floz" }
  ];

  var state = {
    items: [],
    benchmarks: [],
    displayUnit: "floz",
    activeBenchmarkId: ""
  };

  var els = {};
  var copyResetTimer = null;

  function uid() {
    return "id_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }

  function safeSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (_) {}
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parsePositive(raw) {
    var n = parseFloat(String(raw).trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function parseNonNegative(raw) {
    var n = parseFloat(String(raw).trim());
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  function fmtMoney(val) {
    if (!Number.isFinite(val)) return "—";
    var abs = Math.abs(val);
    if (abs === 0) return "$0.00";
    if (abs < 0.01) return "$" + val.toFixed(4);
    if (abs < 0.1) return "$" + val.toFixed(3);
    return "$" + val.toFixed(2);
  }

  function fmtNum(val) {
    if (!Number.isFinite(val)) return "0";
    return Number(val.toFixed(2)).toString();
  }

  function makeItem(overrides) {
    var o = overrides || {};
    return {
      id: uid(),
      name: o.name != null ? String(o.name) : "",
      price: o.price != null ? String(o.price) : "",
      pack: o.pack != null ? String(o.pack) : "1",
      qty: o.qty != null ? String(o.qty) : "",
      unit: o.unit && UNITS[o.unit] && !UNITS[o.unit].displayOnly ? o.unit : "oz"
    };
  }

  function saveState() {
    safeSet(KEYS.items, JSON.stringify(state.items));
    safeSet(KEYS.benchmarks, JSON.stringify(state.benchmarks));
    safeSet(KEYS.prefs, JSON.stringify({
      displayUnit: state.displayUnit,
      activeBenchmarkId: state.activeBenchmarkId
    }));
  }

  function loadState() {
    var hadItemsKey = false;
    try {
      var rawItems = safeGet(KEYS.items);
      if (rawItems !== null) {
        hadItemsKey = true;
        var parsedItems = JSON.parse(rawItems);
        if (Array.isArray(parsedItems)) {
          state.items = parsedItems.map(function (it) {
            return makeItem({
              name: it.name,
              price: it.price,
              pack: it.pack,
              qty: it.qty,
              unit: it.unit
            });
          });
        }
      }
    } catch (_) {}

    try {
      var rawBm = safeGet(KEYS.benchmarks);
      if (rawBm) {
        var parsedBm = JSON.parse(rawBm);
        if (Array.isArray(parsedBm)) {
          state.benchmarks = parsedBm.filter(function (b) {
            return b && typeof b.name === "string" && UNITS[b.unit] && parsePositive(b.price) !== null;
          });
        }
      }
    } catch (_) {}

    try {
      var rawPrefs = safeGet(KEYS.prefs);
      if (rawPrefs) {
        var prefs = JSON.parse(rawPrefs);
        if (prefs.displayUnit && UNITS[prefs.displayUnit]) state.displayUnit = prefs.displayUnit;
        if (typeof prefs.activeBenchmarkId === "string") state.activeBenchmarkId = prefs.activeBenchmarkId;
      }
    } catch (_) {}

    if (!hadItemsKey) {
      state.items = SAMPLE_ITEMS.map(makeItem);
      state.displayUnit = "floz";
      saveState();
    }
  }

  function populateUnitSelect(selectEl, includeDisplayOnly, selected) {
    var groups = { weight: [], volume: [], count: [] };
    Object.keys(UNITS).forEach(function (key) {
      var u = UNITS[key];
      if (!includeDisplayOnly && u.displayOnly) return;
      groups[u.category].push({ key: key, label: u.label });
    });

    selectEl.innerHTML = Object.keys(groups).map(function (cat) {
      var opts = groups[cat].map(function (o) {
        var sel = o.key === selected ? " selected" : "";
        var text = includeDisplayOnly ? "$ / " + o.label : o.label;
        return '<option value="' + esc(o.key) + '"' + sel + '>' + esc(text) + '</option>';
      }).join("");
      return '<optgroup label="' + esc(CATEGORY_LABELS[cat]) + '">' + opts + '</optgroup>';
    }).join("");
  }

  function unitOptionsHtml(selected) {
    var groups = { weight: [], volume: [], count: [] };
    Object.keys(UNITS).forEach(function (key) {
      var u = UNITS[key];
      if (u.displayOnly) return;
      groups[u.category].push({ key: key, label: u.label });
    });
    return Object.keys(groups).map(function (cat) {
      var opts = groups[cat].map(function (o) {
        return '<option value="' + esc(o.key) + '"' + (o.key === selected ? " selected" : "") + '>' + esc(o.label) + '</option>';
      }).join("");
      return '<optgroup label="' + esc(CATEGORY_LABELS[cat]) + '">' + opts + '</optgroup>';
    }).join("");
  }

  function getActiveBenchmark() {
    if (!state.activeBenchmarkId) return null;
    for (var i = 0; i < state.benchmarks.length; i++) {
      if (state.benchmarks[i].id === state.activeBenchmarkId) return state.benchmarks[i];
    }
    return null;
  }

  function analyzeItems() {
    var displayInfo = UNITS[state.displayUnit] || UNITS.oz;
    var activeCat = displayInfo.category;

    var presentCats = {};
    var results = state.items.map(function (item, idx) {
      var unitInfo = UNITS[item.unit] || UNITS.oz;
      var price = parseNonNegative(item.price);
      var pack = parsePositive(item.pack);
      var qty = parsePositive(item.qty);

      var validInputs = price !== null && pack !== null && qty !== null;
      if (validInputs) presentCats[unitInfo.category] = true;

      var totalQtyInItemUnit = validInputs ? pack * qty : null;
      var totalBase = validInputs ? totalQtyInItemUnit * unitInfo.factor : null;
      var pricePerBase = validInputs ? price / totalBase : null;
      var compatible = unitInfo.category === activeCat;
      var normalizedPrice = (validInputs && compatible) ? pricePerBase * displayInfo.factor : null;
      var convertedQty = (validInputs && compatible) ? totalBase / displayInfo.factor : null;

      return {
        item: item,
        index: idx,
        label: item.name.trim() || ("Item " + (idx + 1)),
        unitInfo: unitInfo,
        price: price,
        pack: pack,
        qty: qty,
        totalQtyInItemUnit: totalQtyInItemUnit,
        totalBase: totalBase,
        pricePerBase: pricePerBase,
        compatible: compatible,
        validInputs: validInputs,
        normalizedPrice: normalizedPrice,
        convertedQty: convertedQty
      };
    });

    var catKeys = Object.keys(presentCats);
    var hasMixedCats = catKeys.length > 1;
    var incompatibleItems = results.filter(function (r) { return !r.compatible; });
    var comparable = results.filter(function (r) { return r.validInputs && r.compatible && r.normalizedPrice !== null; });

    var winner = null;
    if (comparable.length > 0) {
      winner = comparable.reduce(function (best, cur) {
        return cur.normalizedPrice < best.normalizedPrice ? cur : best;
      });
    }

    var winners = winner
      ? comparable.filter(function (r) { return Math.abs(r.normalizedPrice - winner.normalizedPrice) < 1e-9; })
      : [];

    var runnerUp = null;
    if (winner && comparable.length > winners.length) {
      var others = comparable.filter(function (r) { return Math.abs(r.normalizedPrice - winner.normalizedPrice) >= 1e-9; });
      runnerUp = others.reduce(function (best, cur) {
        return cur.normalizedPrice < best.normalizedPrice ? cur : best;
      });
    }

    return {
      displayInfo: displayInfo,
      activeCat: activeCat,
      presentCats: catKeys,
      hasMixedCats: hasMixedCats,
      incompatibleItems: incompatibleItems,
      results: results,
      comparable: comparable,
      winner: winner,
      winners: winners,
      runnerUp: runnerUp
    };
  }

  function renderBenchmarkSelect() {
    var active = state.activeBenchmarkId;
    var opts = ['<option value="">None selected</option>'];
    state.benchmarks.forEach(function (b) {
      var u = UNITS[b.unit];
      var sel = b.id === active ? " selected" : "";
      opts.push('<option value="' + esc(b.id) + '"' + sel + '>' + esc(b.name) + ' (' + fmtMoney(Number(b.price)) + '/' + esc(u.label) + ')</option>');
    });
    els.activeBenchmark.innerHTML = opts.join("");
  }

  function renderBenchmarksList() {
    if (state.benchmarks.length === 0) {
      els.bmList.innerHTML = "";
      els.bmEmpty.hidden = false;
      return;
    }
    els.bmEmpty.hidden = true;
    els.bmList.innerHTML = state.benchmarks.map(function (b) {
      var u = UNITS[b.unit];
      var isActive = b.id === state.activeBenchmarkId;
      return (
        '<div class="bm-row' + (isActive ? " bm-row--active" : "") + '" data-bm-id="' + esc(b.id) + '">' +
          '<div class="bm-row__info">' +
            '<span class="bm-row__name">' + esc(b.name) + '</span>' +
            '<span class="bm-row__rate">' + fmtMoney(Number(b.price)) + ' / ' + esc(u.label) + ' (' + esc(CATEGORY_LABELS[u.category]) + ')</span>' +
          '</div>' +
          '<div class="bm-row__actions">' +
            '<button type="button" class="btn btn--ghost btn--sm" data-bm-action="use">' + (isActive ? "Active" : "Compare") + '</button>' +
            '<button type="button" class="tool-icon-btn" data-bm-action="edit" aria-label="Edit ' + esc(b.name) + '" title="Edit">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"></path></svg>' +
            '</button>' +
            '<button type="button" class="tool-icon-btn tool-icon-btn--danger" data-bm-action="delete" aria-label="Delete ' + esc(b.name) + '" title="Delete">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>' +
            '</button>' +
          '</div>' +
        '</div>'
      );
    }).join("");
  }

  function benchmarkComparisonHtml(result, benchmark) {
    if (!benchmark || !result.validInputs) return "";
    var bmUnit = UNITS[benchmark.unit];
    if (!bmUnit) return "";
    if (bmUnit.category !== result.unitInfo.category) {
      return '<div class="item-card__benchmark item-card__benchmark--muted">Target "' + esc(benchmark.name) + '" is ' + esc(CATEGORY_LABELS[bmUnit.category].toLowerCase()) + ' (incompatible unit).</div>';
    }
    var bmPricePerBase = Number(benchmark.price) / bmUnit.factor;
    if (!Number.isFinite(bmPricePerBase) || bmPricePerBase <= 0) return "";

    var diffRatio = (result.pricePerBase - bmPricePerBase) / bmPricePerBase;
    var pct = Math.abs(diffRatio * 100).toFixed(1);
    var bmNormalized = bmPricePerBase * result.unitInfo.factor;
    var perDispDiff = (result.pricePerBase - bmPricePerBase) * (UNITS[state.displayUnit] || result.unitInfo).factor;
    if (Math.abs(diffRatio) < 0.0005) {
      return '<div class="item-card__benchmark item-card__benchmark--even">Matches target "' + esc(benchmark.name) + '"</div>';
    }
    if (diffRatio < 0) {
      return '<div class="item-card__benchmark item-card__benchmark--good">Good deal: ' + pct + '% below target (' + fmtMoney(Math.abs(perDispDiff)) + '/' + esc((UNITS[state.displayUnit] || result.unitInfo).label) + ' less)</div>';
    }
    return '<div class="item-card__benchmark item-card__benchmark--bad">' + pct + '% above target (+' + fmtMoney(Math.abs(perDispDiff)) + '/' + esc((UNITS[state.displayUnit] || result.unitInfo).label) + ')</div>';
  }

  function renderResultsOnly() {
    var analysis = analyzeItems();
    var benchmark = getActiveBenchmark();
    var disp = analysis.displayInfo;

    els.itemCount.textContent = String(state.items.length);
    els.categoryHint.textContent = "Ranking " + CATEGORY_LABELS[analysis.activeCat] + " in $ / " + disp.label;

    // Incompatible unit warning banner
    if (analysis.incompatibleItems.length > 0 && state.items.length > 0) {
      var badNames = analysis.incompatibleItems.map(function (r) {
        return r.label + " (" + r.unitInfo.label + ")";
      }).join(", ");
      els.compatAlert.hidden = false;
      els.compatAlert.innerHTML =
        '<strong>Unit mismatch:</strong> Cannot compare ' + esc(badNames) +
        ' against <strong>' + esc(CATEGORY_LABELS[analysis.activeCat]) + '</strong> ($/' + esc(disp.label) + ').' +
        ' Change the display unit above or match item units to rank everything cleanly.';
    } else {
      els.compatAlert.hidden = true;
      els.compatAlert.textContent = "";
    }

    // Winner banner
    if (analysis.winner && analysis.comparable.length >= 2) {
      els.winnerBanner.hidden = false;
      if (analysis.winners.length === analysis.comparable.length) {
        els.winnerBanner.innerHTML =
          '<div><div class="winner-banner__eyebrow">Tie</div><div class="winner-banner__headline">All comparable items have the exact same unit price</div></div>' +
          '<div class="winner-banner__stat">' + fmtMoney(analysis.winner.normalizedPrice) + ' / ' + esc(disp.label) + '</div>';
      } else {
        var saveVsNext = "";
        if (analysis.runnerUp && analysis.runnerUp.normalizedPrice > 0) {
          var pctSave = ((analysis.runnerUp.normalizedPrice - analysis.winner.normalizedPrice) / analysis.runnerUp.normalizedPrice) * 100;
          saveVsNext = " · " + pctSave.toFixed(1) + "% cheaper than " + analysis.runnerUp.label;
        }
        var tieNote = analysis.winners.length > 1
          ? analysis.winners.map(function (w) { return w.label; }).join(" & ")
          : analysis.winner.label;
        els.winnerBanner.innerHTML =
          '<div>' +
            '<div class="winner-banner__eyebrow">Cheapest option</div>' +
            '<div class="winner-banner__headline">' + esc(tieNote) + esc(saveVsNext) + '</div>' +
          '</div>' +
          '<div class="winner-banner__stat">' + fmtMoney(analysis.winner.normalizedPrice) + ' / ' + esc(disp.label) + '</div>';
      }
    } else {
      els.winnerBanner.hidden = true;
      els.winnerBanner.innerHTML = "";
    }

    // Update each card's visual state & result box without losing input focus
    analysis.results.forEach(function (r) {
      var card = els.grid.querySelector('.item-card[data-id="' + r.item.id + '"]');
      if (!card) return;

      var isWinner = Boolean(analysis.winner && r.validInputs && r.compatible &&
        Math.abs(r.normalizedPrice - analysis.winner.normalizedPrice) < 1e-9 &&
        analysis.comparable.length >= 2);

      card.classList.toggle("item-card--winner", isWinner);
      card.classList.toggle("item-card--incompatible", !r.compatible);

      var resBox = card.querySelector(".item-card__result");
      if (!resBox) return;

      if (!r.compatible) {
        resBox.innerHTML =
          '<div class="item-card__unit-row">' +
            '<span class="item-card__unit-price">—</span>' +
            '<span class="deal-pill deal-pill--warn">Incompatible (' + esc(CATEGORY_LABELS[r.unitInfo.category]) + ')</span>' +
          '</div>' +
          '<p class="item-card__detail">Expected ' + esc(CATEGORY_LABELS[analysis.activeCat].toLowerCase()) + ' unit to compare in $/' + esc(disp.label) + '.</p>';
        return;
      }

      if (!r.validInputs) {
        resBox.innerHTML =
          '<div class="item-card__unit-row">' +
            '<span class="item-card__unit-price">—</span>' +
            '<span class="deal-pill deal-pill--danger">Enter price &amp; size</span>' +
          '</div>' +
          '<p class="item-card__detail">Price must be 0 or more; pack and size must be greater than 0.</p>';
        return;
      }

      var badgeHtml = "";
      var detailParts = [];
      detailParts.push("Total: " + fmtNum(r.totalQtyInItemUnit) + " " + r.unitInfo.label +
        (r.unitInfo.label !== disp.label ? " (" + fmtNum(r.convertedQty) + " " + disp.label + ")" : ""));

      if (analysis.winner && analysis.comparable.length >= 2) {
        if (isWinner) {
          badgeHtml = '<span class="deal-pill deal-pill--best">' + (analysis.winners.length > 1 ? "Tied best" : "Best value") + '</span>';
          if (analysis.runnerUp && analysis.runnerUp.normalizedPrice > 0) {
            var savePct = ((analysis.runnerUp.normalizedPrice - r.normalizedPrice) / analysis.runnerUp.normalizedPrice) * 100;
            var saveAmt = analysis.runnerUp.normalizedPrice - r.normalizedPrice;
            detailParts.push("Saves " + fmtMoney(saveAmt) + "/" + disp.label + " (" + savePct.toFixed(1) + "% less)");
          }
        } else {
          var diffUnit = r.normalizedPrice - analysis.winner.normalizedPrice;
          var pctMore = analysis.winner.normalizedPrice > 0
            ? ((diffUnit / analysis.winner.normalizedPrice) * 100)
            : null;
          var pctSaveIfWinner = r.normalizedPrice > 0
            ? ((diffUnit / r.normalizedPrice) * 100)
            : null;
          badgeHtml = '<span class="deal-pill deal-pill--more">+' + fmtMoney(diffUnit) + '/' + esc(disp.label) +
            (pctMore !== null ? ' (+' + pctMore.toFixed(1) + '%)' : '') + '</span>';
          if (pctSaveIfWinner !== null) {
            detailParts.push("Winner saves " + pctSaveIfWinner.toFixed(1) + "% (" + fmtMoney(diffUnit * r.convertedQty) + " on this size)");
          }
        }
      }

      resBox.innerHTML =
        '<div class="item-card__unit-row">' +
          '<span class="item-card__unit-price">' + fmtMoney(r.normalizedPrice) + ' <span style="font-size:0.78em;font-weight:500;opacity:0.78;">/ ' + esc(disp.label) + '</span></span>' +
          '<div class="item-card__badges">' + badgeHtml + '</div>' +
        '</div>' +
        '<p class="item-card__detail">' + esc(detailParts.join(" · ")) + '</p>' +
        benchmarkComparisonHtml(r, benchmark);
    });
  }

  function renderGrid() {
    var hasItems = state.items.length > 0;
    els.grid.hidden = !hasItems;
    els.emptyState.hidden = hasItems;

    els.grid.innerHTML = state.items.map(function (item, idx) {
      return (
        '<article class="item-card" data-id="' + esc(item.id) + '">' +
          '<div class="item-card__top">' +
            '<label class="sr-only" for="name-' + esc(item.id) + '">Item ' + (idx + 1) + ' name</label>' +
            '<input id="name-' + esc(item.id) + '" class="input item-card__name" type="text" data-field="name" value="' + esc(item.name) + '" placeholder="Item ' + (idx + 1) + '">' +
            '<div class="item-card__actions">' +
              '<button type="button" class="tool-icon-btn" data-action="duplicate" title="Duplicate item" aria-label="Duplicate ' + esc(item.name || "item " + (idx + 1)) + '">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>' +
              '</button>' +
              '<button type="button" class="tool-icon-btn tool-icon-btn--danger" data-action="remove" title="Remove item" aria-label="Remove ' + esc(item.name || "item " + (idx + 1)) + '">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
              '</button>' +
            '</div>' +
          '</div>' +
          '<div class="item-card__fields">' +
            '<div class="field">' +
              '<label class="field-label" for="price-' + esc(item.id) + '">Total price ($)</label>' +
              '<input id="price-' + esc(item.id) + '" class="input mono" type="number" step="any" min="0" inputmode="decimal" data-field="price" value="' + esc(item.price) + '" placeholder="4.99">' +
            '</div>' +
            '<div class="field">' +
              '<label class="field-label" for="pack-' + esc(item.id) + '">Pack qty (&times;)</label>' +
              '<input id="pack-' + esc(item.id) + '" class="input mono" type="number" step="any" min="0.01" inputmode="decimal" data-field="pack" value="' + esc(item.pack) + '" placeholder="1">' +
            '</div>' +
            '<div class="field field--full">' +
              '<label class="field-label" for="qty-' + esc(item.id) + '">Size per unit</label>' +
              '<div class="item-card__size-row">' +
                '<input id="qty-' + esc(item.id) + '" class="input mono" type="number" step="any" min="0.0001" inputmode="decimal" data-field="qty" value="' + esc(item.qty) + '" placeholder="12">' +
                '<select class="input select-input" data-field="unit" aria-label="Unit for ' + esc(item.name || "item " + (idx + 1)) + '">' + unitOptionsHtml(item.unit) + '</select>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="item-card__result" aria-live="polite"></div>' +
        '</article>'
      );
    }).join("");

    renderResultsOnly();
  }

  function buildSummaryText() {
    var analysis = analyzeItems();
    var disp = analysis.displayInfo;
    var lines = ["Unit Price Showdown ($ / " + disp.label + ")"];
    var sorted = analysis.comparable.slice().sort(function (a, b) { return a.normalizedPrice - b.normalizedPrice; });

    if (sorted.length === 0) {
      lines.push("No valid comparable items yet.");
    } else {
      sorted.forEach(function (r, idx) {
        var prefix = idx === 0 && sorted.length > 1 ? "★ " : "• ";
        var extra = "";
        if (idx === 0 && analysis.runnerUp) {
          var savePct = ((analysis.runnerUp.normalizedPrice - r.normalizedPrice) / analysis.runnerUp.normalizedPrice) * 100;
          extra = " — BEST (" + savePct.toFixed(1) + "% cheaper than next)";
        } else if (idx > 0 && analysis.winner && analysis.winner.normalizedPrice > 0) {
          var diff = r.normalizedPrice - analysis.winner.normalizedPrice;
          var pct = (diff / analysis.winner.normalizedPrice) * 100;
          extra = " (+" + fmtMoney(diff) + "/" + disp.label + ", +" + pct.toFixed(1) + "%)";
        }
        lines.push(prefix + r.label + ": " + fmtMoney(r.normalizedPrice) + "/" + disp.label +
          " [" + fmtMoney(r.price) + " for " + fmtNum(r.pack) + "×" + fmtNum(r.qty) + " " + r.unitInfo.label + "]" + extra);
      });
    }

    if (analysis.incompatibleItems.length > 0) {
      lines.push("Excluded (incompatible units): " + analysis.incompatibleItems.map(function (r) { return r.label; }).join(", "));
    }

    var bm = getActiveBenchmark();
    if (bm) {
      lines.push("Benchmark: " + bm.name + " @ " + fmtMoney(Number(bm.price)) + "/" + UNITS[bm.unit].label);
    }

    return lines.join("\n");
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

  function addItem() {
    var defaultCat = (UNITS[state.displayUnit] || UNITS.oz).category;
    var defaultUnit = DEFAULT_DISPLAY_BY_CAT[defaultCat] || "oz";
    var newItem = makeItem({ name: "", price: "", pack: "1", qty: "", unit: defaultUnit });
    state.items.push(newItem);
    saveState();
    renderGrid();
    var nameInput = document.getElementById("name-" + newItem.id);
    if (nameInput) nameInput.focus();
  }

  function openBenchmarkForm(bm) {
    els.bmForm.hidden = false;
    if (bm) {
      els.bmEditId.value = bm.id;
      els.bmName.value = bm.name;
      els.bmPrice.value = bm.price;
      els.bmUnit.value = bm.unit;
      els.bmSaveBtn.textContent = "Update benchmark";
    } else {
      els.bmEditId.value = "";
      els.bmName.value = "";
      els.bmPrice.value = "";
      els.bmUnit.value = state.displayUnit;
      els.bmSaveBtn.textContent = "Save benchmark";
    }
    els.bmName.focus();
  }

  function bindEvents() {
    els.addBtn.addEventListener("click", addItem);
    els.emptyAdd.addEventListener("click", addItem);

    els.sampleBtn.addEventListener("click", function () {
      state.items = SAMPLE_ITEMS.map(makeItem);
      state.displayUnit = "floz";
      els.displayUnit.value = "floz";
      saveState();
      renderGrid();
    });
    els.emptySample.addEventListener("click", function () {
      els.sampleBtn.click();
    });

    els.resetBtn.addEventListener("click", function () {
      if (state.items.length === 0) return;
      state.items = [];
      saveState();
      renderGrid();
    });

    els.copyBtn.addEventListener("click", function () {
      copyText(buildSummaryText(), function () {
        els.copyLabel.textContent = "Copied!";
        window.clearTimeout(copyResetTimer);
        copyResetTimer = window.setTimeout(function () {
          els.copyLabel.textContent = "Copy summary";
        }, 1800);
      });
    });

    els.displayUnit.addEventListener("change", function () {
      state.displayUnit = els.displayUnit.value;
      saveState();
      renderResultsOnly();
    });

    els.activeBenchmark.addEventListener("change", function () {
      state.activeBenchmarkId = els.activeBenchmark.value;
      saveState();
      renderBenchmarksList();
      renderResultsOnly();
    });

    els.grid.addEventListener("input", function (e) {
      var card = e.target.closest(".item-card[data-id]");
      var field = e.target.getAttribute("data-field");
      if (!card || !field) return;
      var id = card.getAttribute("data-id");
      var item = state.items.find(function (it) { return it.id === id; });
      if (!item) return;
      item[field] = e.target.value;
      saveState();
      renderResultsOnly();
    });

    els.grid.addEventListener("change", function (e) {
      if (e.target.getAttribute("data-field") !== "unit") return;
      var card = e.target.closest(".item-card[data-id]");
      if (!card) return;
      var id = card.getAttribute("data-id");
      var item = state.items.find(function (it) { return it.id === id; });
      if (!item) return;
      item.unit = e.target.value;
      saveState();
      renderResultsOnly();
    });

    els.grid.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-action]");
      if (!btn) return;
      var card = btn.closest(".item-card[data-id]");
      if (!card) return;
      var id = card.getAttribute("data-id");
      var idx = state.items.findIndex(function (it) { return it.id === id; });
      if (idx === -1) return;

      var action = btn.getAttribute("data-action");
      if (action === "duplicate") {
        var orig = state.items[idx];
        var copy = makeItem({
          name: (orig.name ? orig.name + " (copy)" : ""),
          price: orig.price,
          pack: orig.pack,
          qty: orig.qty,
          unit: orig.unit
        });
        state.items.splice(idx + 1, 0, copy);
        saveState();
        renderGrid();
      } else if (action === "remove") {
        state.items.splice(idx, 1);
        saveState();
        renderGrid();
      }
    });

    // Benchmarks
    els.bmToggleForm.addEventListener("click", function () {
      if (els.bmForm.hidden) {
        openBenchmarkForm(null);
      } else {
        els.bmForm.hidden = true;
      }
    });

    els.bmCancelBtn.addEventListener("click", function () {
      els.bmForm.hidden = true;
    });

    els.bmForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = els.bmName.value.trim();
      var price = parsePositive(els.bmPrice.value);
      var unit = els.bmUnit.value;
      if (!name || price === null || !UNITS[unit]) return;

      var editId = els.bmEditId.value;
      if (editId) {
        var existing = state.benchmarks.find(function (b) { return b.id === editId; });
        if (existing) {
          existing.name = name;
          existing.price = String(price);
          existing.unit = unit;
        }
      } else {
        var created = { id: uid(), name: name, price: String(price), unit: unit };
        state.benchmarks.unshift(created);
        state.activeBenchmarkId = created.id;
      }

      saveState();
      els.bmForm.hidden = true;
      renderBenchmarkSelect();
      renderBenchmarksList();
      renderResultsOnly();
    });

    els.bmList.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-bm-action]");
      if (!btn) return;
      var row = btn.closest(".bm-row[data-bm-id]");
      if (!row) return;
      var id = row.getAttribute("data-bm-id");
      var action = btn.getAttribute("data-bm-action");
      var bm = state.benchmarks.find(function (b) { return b.id === id; });
      if (!bm) return;

      if (action === "use") {
        state.activeBenchmarkId = state.activeBenchmarkId === id ? "" : id;
        saveState();
        renderBenchmarkSelect();
        renderBenchmarksList();
        renderResultsOnly();
      } else if (action === "edit") {
        openBenchmarkForm(bm);
      } else if (action === "delete") {
        state.benchmarks = state.benchmarks.filter(function (b) { return b.id !== id; });
        if (state.activeBenchmarkId === id) state.activeBenchmarkId = "";
        saveState();
        renderBenchmarkSelect();
        renderBenchmarksList();
        renderResultsOnly();
      }
    });
  }

  function init() {
    els = {
      addBtn: document.getElementById("up-add-btn"),
      copyBtn: document.getElementById("up-copy-btn"),
      copyLabel: document.getElementById("up-copy-label"),
      displayUnit: document.getElementById("up-display-unit"),
      activeBenchmark: document.getElementById("up-active-benchmark"),
      sampleBtn: document.getElementById("up-sample-btn"),
      resetBtn: document.getElementById("up-reset-btn"),
      compatAlert: document.getElementById("up-compat-alert"),
      winnerBanner: document.getElementById("up-winner-banner"),
      itemCount: document.getElementById("up-item-count"),
      categoryHint: document.getElementById("up-category-hint"),
      grid: document.getElementById("up-items-grid"),
      emptyState: document.getElementById("up-empty-state"),
      emptyAdd: document.getElementById("up-empty-add"),
      emptySample: document.getElementById("up-empty-sample"),
      bmToggleForm: document.getElementById("up-bm-toggle-form"),
      bmForm: document.getElementById("up-bm-form"),
      bmEditId: document.getElementById("up-bm-edit-id"),
      bmName: document.getElementById("up-bm-name"),
      bmPrice: document.getElementById("up-bm-price"),
      bmUnit: document.getElementById("up-bm-unit"),
      bmSaveBtn: document.getElementById("up-bm-save-btn"),
      bmCancelBtn: document.getElementById("up-bm-cancel-btn"),
      bmList: document.getElementById("up-bm-list"),
      bmEmpty: document.getElementById("up-bm-empty")
    };

    loadState();
    populateUnitSelect(els.displayUnit, true, state.displayUnit);
    populateUnitSelect(els.bmUnit, true, state.displayUnit);
    renderBenchmarkSelect();
    renderBenchmarksList();
    bindEvents();
    renderGrid();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
