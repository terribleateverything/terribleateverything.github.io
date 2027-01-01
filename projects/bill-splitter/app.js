/* Group Bill & Receipt Splitter — plain vanilla JS
 * localStorage keys namespaced under tae_bill_splitter_*
 * All money math uses integer cents + largest-remainder allocation so
 * individual shares always sum to the exact grand total.
 */
(function () {
  var KEYS = {
    active: "tae_bill_splitter_active",
    history: "tae_bill_splitter_history"
  };

  var MAX_HISTORY = 10;

  var state = null;
  var history = [];
  var els = {};
  var copyResetTimer = null;
  var resetConfirmTimer = null;
  var resetArmed = false;

  function uid() {
    return "id_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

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

  function toCents(raw) {
    var n = parseFloat(String(raw).trim());
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.round(n * 100);
  }

  function fmtCents(cents) {
    var sign = cents < 0 ? "-" : "";
    var abs = Math.abs(Math.round(cents));
    return sign + "$" + (abs / 100).toFixed(2);
  }

  function defaultSampleBill() {
    var a = { id: uid(), name: "Alex" };
    var s = { id: uid(), name: "Sam" };
    var j = { id: uid(), name: "Jordan" };
    return {
      title: "Pizza night",
      diners: [a, s, j],
      items: [
        { id: uid(), name: "Large pepperoni pie", price: "24.00", assigned: [a.id, s.id, j.id], useWeights: false, weights: {} },
        { id: uid(), name: "Garlic knots", price: "8.50", assigned: [a.id, s.id], useWeights: false, weights: {} },
        { id: uid(), name: "Soda", price: "3.25", assigned: [j.id], useWeights: false, weights: {} }
      ],
      taxValue: "8.25",
      taxMode: "pct",
      tipValue: "18",
      tipMode: "pct",
      tipBasis: "pre",
      distMode: "proportional",
      payerId: a.id
    };
  }

  function blankBill() {
    var a = { id: uid(), name: "Person 1" };
    var b = { id: uid(), name: "Person 2" };
    return {
      title: "",
      diners: [a, b],
      items: [
        { id: uid(), name: "", price: "", assigned: [a.id, b.id], useWeights: false, weights: {} }
      ],
      taxValue: "0",
      taxMode: "pct",
      tipValue: "18",
      tipMode: "pct",
      tipBasis: "pre",
      distMode: "proportional",
      payerId: ""
    };
  }

  function normalizeBill(raw) {
    if (!raw || typeof raw !== "object") return defaultSampleBill();
    var diners = Array.isArray(raw.diners)
      ? raw.diners.filter(function (d) { return d && typeof d.id === "string"; }).map(function (d) {
          return { id: d.id, name: String(d.name || "Diner") };
        })
      : [];
    var dinerIds = {};
    diners.forEach(function (d) { dinerIds[d.id] = true; });

    var items = Array.isArray(raw.items)
      ? raw.items.map(function (it) {
          var assigned = Array.isArray(it.assigned)
            ? it.assigned.filter(function (id) { return dinerIds[id]; })
            : [];
          var weights = {};
          if (it.weights && typeof it.weights === "object") {
            Object.keys(it.weights).forEach(function (k) {
              if (dinerIds[k]) weights[k] = String(it.weights[k]);
            });
          }
          return {
            id: typeof it.id === "string" ? it.id : uid(),
            name: String(it.name || ""),
            price: String(it.price || ""),
            assigned: assigned,
            useWeights: Boolean(it.useWeights),
            weights: weights
          };
        })
      : [];

    return {
      title: String(raw.title || ""),
      diners: diners,
      items: items,
      taxValue: raw.taxValue != null ? String(raw.taxValue) : "0",
      taxMode: raw.taxMode === "flat" ? "flat" : "pct",
      tipValue: raw.tipValue != null ? String(raw.tipValue) : "0",
      tipMode: raw.tipMode === "flat" ? "flat" : "pct",
      tipBasis: raw.tipBasis === "post" ? "post" : "pre",
      distMode: raw.distMode === "even" ? "even" : "proportional",
      payerId: raw.payerId && dinerIds[raw.payerId] ? raw.payerId : ""
    };
  }

  function save() {
    safeSet(KEYS.active, JSON.stringify(state));
    safeSet(KEYS.history, JSON.stringify(history));
  }

  function load() {
    try {
      var raw = safeGet(KEYS.active);
      state = raw ? normalizeBill(JSON.parse(raw)) : defaultSampleBill();
    } catch (_) {
      state = defaultSampleBill();
    }
    try {
      var rawHist = safeGet(KEYS.history);
      var parsed = rawHist ? JSON.parse(rawHist) : [];
      history = Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY) : [];
    } catch (_) {
      history = [];
    }
  }

  /* Largest-remainder integer cent allocation.
   * Guarantees sum(result) === totalCents for any non-negative weights.
   * Tracks how many remainder pennies were distributed for transparency.
   */
  function allocateCents(totalCents, entries) {
    // entries: [{ id, weight }]
    var out = {};
    var sumWeights = 0;
    entries.forEach(function (e) {
      out[e.id] = 0;
      if (e.weight > 0) sumWeights += e.weight;
    });

    if (entries.length === 0 || totalCents <= 0 || sumWeights <= 0) {
      return { map: out, remainderCount: 0 };
    }

    var exacts = entries.map(function (e, idx) {
      var w = e.weight > 0 ? e.weight : 0;
      var exact = (totalCents * w) / sumWeights;
      var floored = Math.floor(exact);
      return { id: e.id, idx: idx, floored: floored, rem: exact - floored };
    });

    var assignedSum = exacts.reduce(function (acc, x) { return acc + x.floored; }, 0);
    var remainder = totalCents - assignedSum;

    // Sort descending by fractional remainder, deterministic tie-breaker by index
    var sorted = exacts.slice().sort(function (a, b) {
      if (Math.abs(b.rem - a.rem) > 1e-12) return b.rem - a.rem;
      return a.idx - b.idx;
    });

    for (var i = 0; i < remainder; i++) {
      sorted[i % sorted.length].floored += 1;
    }

    exacts.forEach(function (x) { out[x.id] = x.floored; });
    return { map: out, remainderCount: remainder };
  }

  function calculateBill() {
    var diners = state.diners;
    var subtotals = {};
    var roundingAdjustments = {};
    diners.forEach(function (d) {
      subtotals[d.id] = 0;
      roundingAdjustments[d.id] = 0;
    });

    var totalItemCents = 0;
    var unassignedItems = [];
    var totalRemainderPennies = 0;

    state.items.forEach(function (item, idx) {
      var priceCents = toCents(item.price);
      totalItemCents += priceCents;

      if (priceCents <= 0 && item.assigned.length === 0) return;

      if (item.assigned.length === 0) {
        unassignedItems.push({ label: item.name.trim() || ("Item " + (idx + 1)), cents: priceCents });
        return;
      }

      var entries = item.assigned.map(function (dinerId) {
        var w = 1;
        if (item.useWeights) {
          var rawW = parseFloat(item.weights[dinerId]);
          w = Number.isFinite(rawW) && rawW > 0 ? rawW : 0;
        }
        return { id: dinerId, weight: w };
      });

      var totalW = entries.reduce(function (acc, e) { return acc + e.weight; }, 0);
      if (totalW <= 0) {
        unassignedItems.push({ label: (item.name.trim() || ("Item " + (idx + 1))) + " (zero weights)", cents: priceCents });
        return;
      }

      var alloc = allocateCents(priceCents, entries);
      totalRemainderPennies += alloc.remainderCount;
      Object.keys(alloc.map).forEach(function (id) {
        subtotals[id] = (subtotals[id] || 0) + alloc.map[id];
      });
    });

    var assignedSubtotalCents = Object.keys(subtotals).reduce(function (acc, k) { return acc + subtotals[k]; }, 0);
    var taxNum = parseFloat(state.taxValue);
    if (!Number.isFinite(taxNum) || taxNum < 0) taxNum = 0;
    var taxCents = state.taxMode === "flat"
      ? Math.round(taxNum * 100)
      : Math.round(assignedSubtotalCents * (taxNum / 100));

    var tipNum = parseFloat(state.tipValue);
    if (!Number.isFinite(tipNum) || tipNum < 0) tipNum = 0;
    var tipBaseCents = state.tipBasis === "post"
      ? assignedSubtotalCents + taxCents
      : assignedSubtotalCents;
    var tipCents = state.tipMode === "flat"
      ? Math.round(tipNum * 100)
      : Math.round(tipBaseCents * (tipNum / 100));

    var grandTotalCents = assignedSubtotalCents + taxCents + tipCents;

    // Distribute tax & tip
    var taxAlloc = {};
    var tipAlloc = {};
    diners.forEach(function (d) { taxAlloc[d.id] = 0; tipAlloc[d.id] = 0; });

    if (diners.length > 0) {
      var distEntries;
      if (state.distMode === "even" || assignedSubtotalCents <= 0) {
        distEntries = diners.map(function (d) { return { id: d.id, weight: 1 }; });
      } else {
        distEntries = diners.map(function (d) { return { id: d.id, weight: subtotals[d.id] }; });
      }

      var taxRes = allocateCents(taxCents, distEntries);
      var tipRes = allocateCents(tipCents, distEntries);
      taxAlloc = taxRes.map;
      tipAlloc = tipRes.map;
      totalRemainderPennies += taxRes.remainderCount + tipRes.remainderCount;
    }

    var shares = diners.map(function (d) {
      var sub = subtotals[d.id] || 0;
      var tx = taxAlloc[d.id] || 0;
      var tp = tipAlloc[d.id] || 0;
      return {
        id: d.id,
        name: d.name.trim() || "Diner",
        subtotal: sub,
        tax: tx,
        tip: tp,
        total: sub + tx + tp
      };
    });

    var sumShares = shares.reduce(function (acc, s) { return acc + s.total; }, 0);

    var settlements = [];
    if (state.payerId) {
      var payer = diners.find(function (d) { return d.id === state.payerId; });
      if (payer) {
        shares.forEach(function (s) {
          if (s.id === payer.id || s.total <= 0) return;
          settlements.push({ from: s.name, to: payer.name.trim() || "Payer", cents: s.total });
        });
      }
    }

    return {
      totalItemCents: totalItemCents,
      assignedSubtotalCents: assignedSubtotalCents,
      unassignedItems: unassignedItems,
      taxCents: taxCents,
      tipCents: tipCents,
      grandTotalCents: grandTotalCents,
      sumShares: sumShares,
      shares: shares,
      settlements: settlements,
      totalRemainderPennies: totalRemainderPennies
    };
  }

  function renderDiners() {
    els.dinerCount.textContent = String(state.diners.length);
    els.dinersEmpty.hidden = state.diners.length > 0;

    els.dinersList.innerHTML = state.diners.map(function (d) {
      return (
        '<div class="diner-chip" data-diner-id="' + esc(d.id) + '">' +
          '<input class="diner-chip__input" type="text" value="' + esc(d.name) + '" data-diner-rename aria-label="Rename ' + esc(d.name) + '" maxlength="40">' +
          '<button type="button" class="diner-chip__remove" data-diner-remove aria-label="Remove ' + esc(d.name) + '" title="Remove diner">&times;</button>' +
        '</div>'
      );
    }).join("");

    // Sync payer dropdown
    var options = ['<option value="">No one selected</option>'];
    state.diners.forEach(function (d) {
      var sel = d.id === state.payerId ? " selected" : "";
      options.push('<option value="' + esc(d.id) + '"' + sel + '>' + esc(d.name || "Diner") + '</option>');
    });
    els.payerSelect.innerHTML = options.join("");
  }

  function renderItems() {
    els.itemCount.textContent = String(state.items.length);
    els.itemsEmpty.hidden = state.items.length > 0;

    els.itemsList.innerHTML = state.items.map(function (item, idx) {
      var allIds = state.diners.map(function (d) { return d.id; });
      var isEveryone = allIds.length > 0 && item.assigned.length === allIds.length;
      var unassigned = state.diners.length > 0 && item.assigned.length === 0 && toCents(item.price) > 0;

      var assignChips = state.diners.map(function (d) {
        var on = item.assigned.indexOf(d.id) !== -1;
        return '<button type="button" class="assign-chip" data-item-toggle-diner="' + esc(d.id) + '" aria-pressed="' + (on ? "true" : "false") + '">' + esc(d.name || "Diner") + '</button>';
      }).join("");

      var weightsHtml = "";
      if (item.useWeights && item.assigned.length > 0) {
        var wFields = item.assigned.map(function (id) {
          var d = state.diners.find(function (x) { return x.id === id; });
          if (!d) return "";
          var val = item.weights[id] != null ? item.weights[id] : "1";
          return (
            '<label class="weight-field">' +
              '<span>' + esc(d.name || "Diner") + '</span>' +
              '<input class="weight-input" type="number" min="0" step="any" inputmode="decimal" data-item-weight="' + esc(id) + '" value="' + esc(val) + '" aria-label="Share weight for ' + esc(d.name || "Diner") + '">' +
            '</label>'
          );
        }).join("");
        weightsHtml = '<div class="weights-grid">' + wFields + '</div>';
      }

      return (
        '<div class="bs-item' + (unassigned ? " bs-item--unassigned" : "") + '" data-item-id="' + esc(item.id) + '">' +
          '<div class="bs-item__top">' +
            '<input class="input" type="text" data-item-field="name" value="' + esc(item.name) + '" placeholder="Item ' + (idx + 1) + ' (e.g. Nachos)" aria-label="Item ' + (idx + 1) + ' name">' +
            '<input class="input mono bs-item__price" type="number" step="any" min="0" inputmode="decimal" data-item-field="price" value="' + esc(item.price) + '" placeholder="0.00" aria-label="Item ' + (idx + 1) + ' price">' +
            '<button type="button" class="tool-icon-btn" data-item-remove aria-label="Remove item ' + (idx + 1) + '" title="Remove item">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
            '</button>' +
          '</div>' +
          '<div class="bs-item__assign-bar">' +
            '<span class="bs-item__assign-label">Split between</span>' +
            '<div class="bs-item__assign-tools">' +
              '<button type="button" class="mini-pill" data-item-everyone aria-pressed="' + (isEveryone ? "true" : "false") + '">Everyone</button>' +
              '<button type="button" class="mini-pill" data-item-weights-toggle aria-pressed="' + (item.useWeights ? "true" : "false") + '">Custom shares</button>' +
            '</div>' +
          '</div>' +
          '<div class="assign-chips">' + (assignChips || '<span class="muted-note">Add diners above to assign.</span>') + '</div>' +
          weightsHtml +
        '</div>'
      );
    }).join("");
  }

  function renderControls() {
    els.billTitle.value = state.title;
    els.taxValue.value = state.taxValue;
    els.tipValue.value = state.tipValue;
    els.payerSelect.value = state.payerId;

    document.querySelectorAll("[data-tax-mode]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-tax-mode") === state.taxMode ? "true" : "false");
    });
    document.querySelectorAll("[data-tip-mode]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-tip-mode") === state.tipMode ? "true" : "false");
    });
    document.querySelectorAll("[data-tip-basis]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-tip-basis") === state.tipBasis ? "true" : "false");
    });
    document.querySelectorAll("[data-dist-mode]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-dist-mode") === state.distMode ? "true" : "false");
    });
  }

  function renderSummary() {
    var calc = calculateBill();

    if (calc.unassignedItems.length > 0) {
      var list = calc.unassignedItems.map(function (u) {
        return u.label + " (" + fmtCents(u.cents) + ")";
      }).join(", ");
      els.unassignedAlert.hidden = false;
      els.unassignedAlert.innerHTML = "<strong>Unassigned charge:</strong> " + esc(list) + " not assigned to any diner yet.";
    } else {
      els.unassignedAlert.hidden = true;
      els.unassignedAlert.textContent = "";
    }

    els.sumSubtotal.textContent = fmtCents(calc.assignedSubtotalCents);
    els.sumTax.textContent = fmtCents(calc.taxCents);
    els.sumTip.textContent = fmtCents(calc.tipCents);
    els.sumTotal.textContent = fmtCents(calc.grandTotalCents);

    if (calc.totalRemainderPennies > 0 && state.diners.length > 0) {
      els.roundingNote.hidden = false;
      els.roundingNote.textContent = "Penny-perfect rounding: " + calc.totalRemainderPennies +
        " remainder cent" + (calc.totalRemainderPennies === 1 ? "" : "s") + " allocated via largest remainder.";
    } else {
      els.roundingNote.hidden = true;
    }

    els.sharesList.innerHTML = calc.shares.map(function (s) {
      var isPayer = s.id === state.payerId;
      return (
        '<div class="share-row' + (isPayer ? " share-row--payer" : "") + '">' +
          '<div class="share-row__top">' +
            '<span class="share-row__name">' + esc(s.name) + (isPayer ? '<span class="share-row__payer-tag">Paid</span>' : "") + '</span>' +
            '<span class="share-row__total">' + fmtCents(s.total) + '</span>' +
          '</div>' +
          '<div class="share-row__breakdown">Sub ' + fmtCents(s.subtotal) + ' · Tax ' + fmtCents(s.tax) + ' · Tip ' + fmtCents(s.tip) + '</div>' +
        '</div>'
      );
    }).join("");

    if (calc.settlements.length > 0) {
      els.settlementBox.hidden = false;
      els.settlementList.innerHTML = calc.settlements.map(function (st) {
        return '<li>' + esc(st.from) + ' owes ' + esc(st.to) + ' <strong>' + fmtCents(st.cents) + '</strong></li>';
      }).join("");
    } else {
      els.settlementBox.hidden = true;
      els.settlementList.innerHTML = "";
    }

    var exactMatch = calc.sumShares === calc.grandTotalCents;
    els.checksum.textContent = state.diners.length > 0
      ? (exactMatch ? "✓ Shares sum exactly to " + fmtCents(calc.grandTotalCents) : "Sum mismatch: " + fmtCents(calc.sumShares))
      : "";
  }

  function renderHistory() {
    els.historyCount.textContent = String(history.length);
    els.historyEmpty.hidden = history.length > 0;

    els.historyList.innerHTML = history.map(function (entry) {
      var label = entry.bill.title ? entry.bill.title : "Untitled bill";
      return (
        '<div class="history-row" data-hist-id="' + esc(entry.id) + '">' +
          '<div class="history-row__info">' +
            '<span class="history-row__title">' + esc(label) + '</span>' +
            '<span class="history-row__meta">' + fmtCents(entry.totalCents) + ' · ' + entry.dinerCount + ' diners · ' + esc(entry.dateLabel) + '</span>' +
          '</div>' +
          '<div class="history-row__actions">' +
            '<button type="button" class="btn btn--ghost btn--sm" data-hist-action="load">Load</button>' +
            '<button type="button" class="tool-icon-btn" data-hist-action="delete" aria-label="Delete saved bill ' + esc(label) + '" title="Delete">&times;</button>' +
          '</div>' +
        '</div>'
      );
    }).join("");
  }

  function buildSummaryText() {
    var calc = calculateBill();
    var lines = [];
    lines.push((state.title ? state.title + " — " : "") + "Bill Split Summary");
    lines.push("Subtotal: " + fmtCents(calc.assignedSubtotalCents) + " | Tax: " + fmtCents(calc.taxCents) + " | Tip: " + fmtCents(calc.tipCents));
    lines.push("Grand Total: " + fmtCents(calc.grandTotalCents));
    lines.push("");

    calc.shares.forEach(function (s) {
      var payerMark = s.id === state.payerId ? " (paid)" : "";
      lines.push("• " + s.name + payerMark + ": " + fmtCents(s.total) +
        " (" + fmtCents(s.subtotal) + " + " + fmtCents(s.tax) + " tax + " + fmtCents(s.tip) + " tip)");
    });

    if (calc.settlements.length > 0) {
      lines.push("");
      lines.push("Settlements:");
      calc.settlements.forEach(function (st) {
        lines.push("→ " + st.from + " owes " + st.to + " " + fmtCents(st.cents));
      });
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

  function renderAll() {
    renderDiners();
    renderItems();
    renderControls();
    renderSummary();
    renderHistory();
  }

  function bindEvents() {
    els.billTitle.addEventListener("input", function () {
      state.title = els.billTitle.value;
      save();
    });

    els.addDinerForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = els.dinerNameInput.value.trim();
      if (!name) return;
      state.diners.push({ id: uid(), name: name });
      els.dinerNameInput.value = "";
      save();
      renderDiners();
      renderItems();
      renderSummary();
    });

    els.dinersList.addEventListener("input", function (e) {
      if (!e.target.hasAttribute("data-diner-rename")) return;
      var chip = e.target.closest(".diner-chip[data-diner-id]");
      if (!chip) return;
      var d = state.diners.find(function (x) { return x.id === chip.getAttribute("data-diner-id"); });
      if (!d) return;
      d.name = e.target.value;
      save();
      // Keep payer dropdown & assign chips text in sync without dropping focus on rename input
      var opt = els.payerSelect.querySelector('option[value="' + d.id + '"]');
      if (opt) opt.textContent = d.name || "Diner";
      document.querySelectorAll('[data-item-toggle-diner="' + d.id + '"]').forEach(function (b) {
        b.textContent = d.name || "Diner";
      });
      renderSummary();
    });

    els.dinersList.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-diner-remove]");
      if (!btn) return;
      var chip = btn.closest(".diner-chip[data-diner-id]");
      if (!chip) return;
      var id = chip.getAttribute("data-diner-id");
      state.diners = state.diners.filter(function (d) { return d.id !== id; });
      state.items.forEach(function (it) {
        it.assigned = it.assigned.filter(function (x) { return x !== id; });
        delete it.weights[id];
      });
      if (state.payerId === id) state.payerId = "";
      save();
      renderDiners();
      renderItems();
      renderSummary();
    });

    els.addItemBtn.addEventListener("click", function () {
      state.items.push({
        id: uid(),
        name: "",
        price: "",
        assigned: state.diners.map(function (d) { return d.id; }),
        useWeights: false,
        weights: {}
      });
      save();
      renderItems();
      renderSummary();
      var inputs = els.itemsList.querySelectorAll('[data-item-field="name"]');
      if (inputs.length > 0) inputs[inputs.length - 1].focus();
    });

    els.itemsList.addEventListener("input", function (e) {
      var row = e.target.closest(".bs-item[data-item-id]");
      if (!row) return;
      var item = state.items.find(function (it) { return it.id === row.getAttribute("data-item-id"); });
      if (!item) return;

      var field = e.target.getAttribute("data-item-field");
      if (field) {
        item[field] = e.target.value;
        var unassigned = state.diners.length > 0 && item.assigned.length === 0 && toCents(item.price) > 0;
        row.classList.toggle("bs-item--unassigned", unassigned);
        save();
        renderSummary();
        return;
      }

      var weightFor = e.target.getAttribute("data-item-weight");
      if (weightFor) {
        item.weights[weightFor] = e.target.value;
        save();
        renderSummary();
      }
    });

    els.itemsList.addEventListener("click", function (e) {
      var row = e.target.closest(".bs-item[data-item-id]");
      if (!row) return;
      var id = row.getAttribute("data-item-id");
      var item = state.items.find(function (it) { return it.id === id; });
      if (!item) return;

      if (e.target.closest("[data-item-remove]")) {
        state.items = state.items.filter(function (it) { return it.id !== id; });
        save();
        renderItems();
        renderSummary();
        return;
      }

      if (e.target.closest("[data-item-everyone]")) {
        var allIds = state.diners.map(function (d) { return d.id; });
        item.assigned = item.assigned.length === allIds.length ? [] : allIds;
        save();
        renderItems();
        renderSummary();
        return;
      }

      if (e.target.closest("[data-item-weights-toggle]")) {
        item.useWeights = !item.useWeights;
        if (item.useWeights) {
          item.assigned.forEach(function (dId) {
            if (item.weights[dId] == null) item.weights[dId] = "1";
          });
        }
        save();
        renderItems();
        renderSummary();
        return;
      }

      var toggleBtn = e.target.closest("[data-item-toggle-diner]");
      if (toggleBtn) {
        var dId = toggleBtn.getAttribute("data-item-toggle-diner");
        var idx = item.assigned.indexOf(dId);
        if (idx >= 0) {
          item.assigned.splice(idx, 1);
        } else {
          item.assigned.push(dId);
          if (item.weights[dId] == null) item.weights[dId] = "1";
        }
        save();
        renderItems();
        renderSummary();
      }
    });

    // Tax / tip / rules
    els.taxValue.addEventListener("input", function () {
      state.taxValue = els.taxValue.value;
      save();
      renderSummary();
    });

    els.tipValue.addEventListener("input", function () {
      state.tipValue = els.tipValue.value;
      save();
      renderSummary();
    });

    els.payerSelect.addEventListener("change", function () {
      state.payerId = els.payerSelect.value;
      save();
      renderSummary();
    });

    document.addEventListener("click", function (e) {
      var taxMode = e.target.closest("[data-tax-mode]");
      if (taxMode) {
        state.taxMode = taxMode.getAttribute("data-tax-mode");
        save();
        renderControls();
        renderSummary();
        return;
      }

      var tipMode = e.target.closest("[data-tip-mode]");
      if (tipMode) {
        state.tipMode = tipMode.getAttribute("data-tip-mode");
        save();
        renderControls();
        renderSummary();
        return;
      }

      var tipPreset = e.target.closest("[data-tip-preset]");
      if (tipPreset) {
        state.tipMode = "pct";
        state.tipValue = tipPreset.getAttribute("data-tip-preset");
        save();
        renderControls();
        renderSummary();
        return;
      }

      var tipBasis = e.target.closest("[data-tip-basis]");
      if (tipBasis) {
        state.tipBasis = tipBasis.getAttribute("data-tip-basis");
        save();
        renderControls();
        renderSummary();
        return;
      }

      var distMode = e.target.closest("[data-dist-mode]");
      if (distMode) {
        state.distMode = distMode.getAttribute("data-dist-mode");
        save();
        renderControls();
        renderSummary();
      }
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

    // Save snapshot to history
    els.saveHistoryBtn.addEventListener("click", function () {
      var calc = calculateBill();
      var snapshot = {
        id: uid(),
        dateLabel: new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        totalCents: calc.grandTotalCents,
        dinerCount: state.diners.length,
        bill: JSON.parse(JSON.stringify(state))
      };
      history.unshift(snapshot);
      if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
      save();
      renderHistory();
      var origText = els.saveHistoryBtn.textContent;
      els.saveHistoryBtn.textContent = "Saved!";
      window.setTimeout(function () { els.saveHistoryBtn.textContent = origText; }, 1400);
    });

    // History actions
    els.historyList.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-hist-action]");
      if (!btn) return;
      var row = btn.closest(".history-row[data-hist-id]");
      if (!row) return;
      var id = row.getAttribute("data-hist-id");
      var action = btn.getAttribute("data-hist-action");

      if (action === "load") {
        var found = history.find(function (h) { return h.id === id; });
        if (!found) return;
        state = normalizeBill(JSON.parse(JSON.stringify(found.bill)));
        save();
        renderAll();
      } else if (action === "delete") {
        history = history.filter(function (h) { return h.id !== id; });
        save();
        renderHistory();
      }
    });

    // Two-step New Bill reset guard
    els.newBillBtn.addEventListener("click", function () {
      if (!resetArmed) {
        resetArmed = true;
        els.newBillBtn.textContent = "Confirm reset?";
        els.newBillBtn.classList.add("btn--confirm-danger");
        window.clearTimeout(resetConfirmTimer);
        resetConfirmTimer = window.setTimeout(function () {
          resetArmed = false;
          els.newBillBtn.textContent = "New bill";
          els.newBillBtn.classList.remove("btn--confirm-danger");
        }, 3200);
        return;
      }
      resetArmed = false;
      window.clearTimeout(resetConfirmTimer);
      els.newBillBtn.textContent = "New bill";
      els.newBillBtn.classList.remove("btn--confirm-danger");
      state = blankBill();
      save();
      renderAll();
    });
  }

  function init() {
    els = {
      billTitle: document.getElementById("bs-bill-title"),
      addDinerForm: document.getElementById("bs-add-diner-form"),
      dinerNameInput: document.getElementById("bs-diner-name-input"),
      dinerCount: document.getElementById("bs-diner-count"),
      dinersList: document.getElementById("bs-diners-list"),
      dinersEmpty: document.getElementById("bs-diners-empty"),
      itemCount: document.getElementById("bs-item-count"),
      addItemBtn: document.getElementById("bs-add-item-btn"),
      itemsList: document.getElementById("bs-items-list"),
      itemsEmpty: document.getElementById("bs-items-empty"),
      taxValue: document.getElementById("bs-tax-value"),
      tipValue: document.getElementById("bs-tip-value"),
      payerSelect: document.getElementById("bs-payer-select"),
      saveHistoryBtn: document.getElementById("bs-save-history-btn"),
      newBillBtn: document.getElementById("bs-new-bill-btn"),
      copyBtn: document.getElementById("bs-copy-btn"),
      copyLabel: document.getElementById("bs-copy-label"),
      unassignedAlert: document.getElementById("bs-unassigned-alert"),
      sumSubtotal: document.getElementById("bs-sum-subtotal"),
      sumTax: document.getElementById("bs-sum-tax"),
      sumTip: document.getElementById("bs-sum-tip"),
      sumTotal: document.getElementById("bs-sum-total"),
      roundingNote: document.getElementById("bs-rounding-note"),
      sharesList: document.getElementById("bs-shares-list"),
      settlementBox: document.getElementById("bs-settlement-box"),
      settlementList: document.getElementById("bs-settlement-list"),
      checksum: document.getElementById("bs-checksum"),
      historyCount: document.getElementById("bs-history-count"),
      historyList: document.getElementById("bs-history-list"),
      historyEmpty: document.getElementById("bs-history-empty")
    };

    load();
    bindEvents();
    renderAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
