/* Timezones — World Clock & 24-hour Overlap Scrubber
 * Uses native Intl.DateTimeFormat for accurate DST handling (no hardcoded offsets).
 * localStorage namespace: tae_timezones_*
 */
(function () {
  var KEYS = {
    zones: "tae_timezones_zones",
    prefs: "tae_timezones_prefs"
  };

  var FALLBACK_ZONES = [
    "UTC", "America/Los_Angeles", "America/Denver", "America/Chicago", "America/New_York",
    "America/Toronto", "America/Vancouver", "America/Mexico_City", "America/Sao_Paulo",
    "America/Argentina/Buenos_Aires", "America/Anchorage", "Pacific/Honolulu",
    "Europe/London", "Europe/Dublin", "Europe/Lisbon", "Europe/Paris", "Europe/Berlin",
    "Europe/Madrid", "Europe/Rome", "Europe/Amsterdam", "Europe/Zurich", "Europe/Stockholm",
    "Europe/Warsaw", "Europe/Athens", "Europe/Istanbul", "Africa/Cairo", "Africa/Johannesburg",
    "Africa/Lagos", "Asia/Dubai", "Asia/Kolkata", "Asia/Bangkok", "Asia/Singapore",
    "Asia/Hong_Kong", "Asia/Shanghai", "Asia/Seoul", "Asia/Tokyo", "Asia/Manila",
    "Australia/Perth", "Australia/Sydney", "Australia/Melbourne", "Pacific/Auckland"
  ];

  var PRESETS = [
    { label: "UTC", tz: "UTC" },
    { label: "Los Angeles", tz: "America/Los_Angeles" },
    { label: "New York", tz: "America/New_York" },
    { label: "London", tz: "Europe/London" },
    { label: "Paris", tz: "Europe/Paris" },
    { label: "Berlin", tz: "Europe/Berlin" },
    { label: "Singapore", tz: "Asia/Singapore" },
    { label: "Tokyo", tz: "Asia/Tokyo" },
    { label: "Sydney", tz: "Australia/Sydney" }
  ];

  var allZones = [];
  var zones = [];
  var prefs = {
    hour12: true,
    workStart: 9,
    workEnd: 17
  };
  var refDateStr = "";
  var scrubMinutes = 720;
  var toastTimer = null;
  var els = {};

  function uid() {
    return "tz_" + Math.random().toString(36).slice(2, 9);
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

  function isValidTz(tz) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return true;
    } catch (_) {
      return false;
    }
  }

  function getLocalTz() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch (_) {
      return "UTC";
    }
  }

  function prettyCity(tz) {
    if (tz === "UTC") return "UTC";
    var part = tz.split("/").pop() || tz;
    return part.replace(/_/g, " ");
  }

  function initZonesList() {
    try {
      if (typeof Intl.supportedValuesOf === "function") {
        allZones = Intl.supportedValuesOf("timeZone").slice();
      }
    } catch (_) {}
    if (!allZones || allZones.length === 0) allZones = FALLBACK_ZONES.slice();
    if (allZones.indexOf("UTC") === -1) allZones.unshift("UTC");
  }

  function getParts(date, tz) {
    var dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
      timeZoneName: "short"
    });
    var map = {};
    dtf.formatToParts(date).forEach(function (p) {
      map[p.type] = p.value;
    });
    return {
      year: Number(map.year),
      month: Number(map.month),
      day: Number(map.day),
      hour: Number(map.hour) % 24,
      minute: Number(map.minute),
      weekday: map.weekday || "",
      tzName: map.timeZoneName || "",
      dateKey: map.year + "-" + map.month + "-" + map.day
    };
  }

  /* Converts wall-clock (YYYY-MM-DD, minutes) in `tz` into an accurate UTC Date,
   * iterating once to settle DST offsets cleanly.
   */
  function wallTimeToUtc(dateStr, minutesOfDay, tz) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m) return new Date();
    var y = Number(m[1]);
    var mo = Number(m[2]);
    var d = Number(m[3]);
    var hr = Math.floor(minutesOfDay / 60);
    var min = minutesOfDay % 60;

    var guessUtc = Date.UTC(y, mo - 1, d, hr, min, 0);
    for (var pass = 0; pass < 2; pass++) {
      var p = getParts(new Date(guessUtc), tz);
      var wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0);
      var targetAsUtc = Date.UTC(y, mo - 1, d, hr, min, 0);
      guessUtc += (targetAsUtc - wallAsUtc);
    }
    return new Date(guessUtc);
  }

  function dayDiff(refKey, targetKey) {
    var r = refKey.split("-").map(Number);
    var t = targetKey.split("-").map(Number);
    var rMs = Date.UTC(r[0], r[1] - 1, r[2]);
    var tMs = Date.UTC(t[0], t[1] - 1, t[2]);
    return Math.round((tMs - rMs) / 86400000);
  }

  function formatTime(date, tz, hour12) {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: hour12 ? "numeric" : "2-digit",
      minute: "2-digit",
      hour12: hour12
    }).format(date);
  }

  function formatDateShort(date, tz) {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short",
      month: "short",
      day: "numeric"
    }).format(date);
  }

  function hourLabel(hr, hour12) {
    if (!hour12) return String(hr).padStart(2, "0");
    if (hr === 0) return "12a";
    if (hr < 12) return hr + "a";
    if (hr === 12) return "12p";
    return (hr - 12) + "p";
  }

  function isWorkHour(hr) {
    var s = prefs.workStart;
    var e = prefs.workEnd;
    if (s < e) return hr >= s && hr < e;
    if (s > e) return hr >= s || hr < e;
    return false;
  }

  function saveState() {
    safeSet(KEYS.zones, JSON.stringify(zones));
    safeSet(KEYS.prefs, JSON.stringify(prefs));
  }

  function loadState() {
    try {
      var rawP = safeGet(KEYS.prefs);
      if (rawP) {
        var p = JSON.parse(rawP);
        if (typeof p.hour12 === "boolean") prefs.hour12 = p.hour12;
        if (Number.isInteger(p.workStart) && p.workStart >= 0 && p.workStart <= 23) prefs.workStart = p.workStart;
        if (Number.isInteger(p.workEnd) && p.workEnd >= 0 && p.workEnd <= 23) prefs.workEnd = p.workEnd;
      }
    } catch (_) {}

    try {
      var rawZ = safeGet(KEYS.zones);
      if (rawZ) {
        var parsed = JSON.parse(rawZ);
        if (Array.isArray(parsed) && parsed.length > 0) {
          zones = parsed.filter(function (z) { return z && isValidTz(z.tz); }).map(function (z) {
            return { id: z.id || uid(), tz: z.tz, label: String(z.label || prettyCity(z.tz)) };
          });
        }
      }
    } catch (_) {}

    if (zones.length === 0) {
      var local = getLocalTz();
      zones = [{ id: uid(), tz: local, label: prettyCity(local) }];
      var defaults = ["America/New_York", "Europe/London", "Asia/Tokyo"];
      defaults.forEach(function (d) {
        if (d !== local && zones.length < 4 && isValidTz(d)) {
          zones.push({ id: uid(), tz: d, label: prettyCity(d) });
        }
      });
    }
  }

  function resetToNow() {
    var refTz = zones.length > 0 ? zones[0].tz : getLocalTz();
    var p = getParts(new Date(), refTz);
    refDateStr = p.dateKey;
    scrubMinutes = Math.round((p.hour * 60 + p.minute) / 15) * 15;
    if (scrubMinutes >= 1440) scrubMinutes = 1425;
    els.date.value = refDateStr;
    els.slider.value = String(scrubMinutes);
  }

  function populateWorkSelects() {
    var opts = [];
    for (var h = 0; h < 24; h++) {
      opts.push('<option value="' + h + '">' + String(h).padStart(2, "0") + ":00</option>");
    }
    els.workStart.innerHTML = opts.join("");
    els.workEnd.innerHTML = opts.join("");
    els.workStart.value = String(prefs.workStart);
    els.workEnd.value = String(prefs.workEnd);
  }

  function getRefDate() {
    var refTz = zones.length > 0 ? zones[0].tz : getLocalTz();
    return wallTimeToUtc(refDateStr, scrubMinutes, refTz);
  }

  function render() {
    els.fmt12.setAttribute("aria-pressed", prefs.hour12 ? "true" : "false");
    els.fmt24.setAttribute("aria-pressed", prefs.hour12 ? "false" : "true");

    var refZone = zones[0] || { tz: getLocalTz(), label: "Local" };
    var refMoment = getRefDate();
    var refParts = getParts(refMoment, refZone.tz);

    els.refLabel.textContent = refZone.label;
    els.sliderReadout.textContent = formatTime(refMoment, refZone.tz, prefs.hour12) + " · " + formatDateShort(refMoment, refZone.tz) + " (" + refParts.tzName + ")";
    els.zoneCount.textContent = String(zones.length);

    // Precompute overlap hours across reference day (0..23)
    var overlapHours = [];
    for (var rh = 0; rh < 24; rh++) {
      var probe = wallTimeToUtc(refDateStr, rh * 60, refZone.tz);
      var allInWork = zones.length > 0 && zones.every(function (z) {
        return isWorkHour(getParts(probe, z.tz).hour);
      });
      if (allInWork) overlapHours.push(rh);
    }

    if (zones.length <= 1) {
      els.overlapBanner.textContent = "Pin two or more cities to highlight shared working hours.";
    } else if (overlapHours.length === 0) {
      els.overlapBanner.textContent = "No exact shared working hours across all " + zones.length + " pinned zones (try widening work hours above).";
    } else {
      var formatted = overlapHours.map(function (h) { return hourLabel(h, prefs.hour12); }).join(", ");
      els.overlapBanner.innerHTML = "<strong>" + overlapHours.length + "h overlap</strong> in " + esc(refZone.label) + ": <span class=\"mono\">" + esc(formatted) + "</span>";
    }

    // Build cards
    var markerPct = ((scrubMinutes / 1440) * 100).toFixed(2);
    els.zonesList.innerHTML = zones.map(function (z, idx) {
      var p = getParts(refMoment, z.tz);
      var diff = dayDiff(refParts.dateKey, p.dateKey);
      var dayBadge = "";
      if (diff > 0) dayBadge = '<span class="day-badge day-badge--pos">+' + diff + " day</span>";
      else if (diff < 0) dayBadge = '<span class="day-badge day-badge--neg">' + diff + " day</span>";

      var hoursHtml = [];
      for (var rh = 0; rh < 24; rh++) {
        var slotDate = wallTimeToUtc(refDateStr, rh * 60, refZone.tz);
        var slotHr = getParts(slotDate, z.tz).hour;
        var cls = "tz-hour ";
        if (zones.length > 1 && overlapHours.indexOf(rh) !== -1) cls += "tz-hour--overlap";
        else if (isWorkHour(slotHr)) cls += "tz-hour--work";
        else if (slotHr >= 6 && slotHr < 23) cls += "tz-hour--awake";
        else cls += "tz-hour--sleep";
        hoursHtml.push('<div class="' + cls + '" title="' + esc(z.label + " " + hourLabel(slotHr, prefs.hour12)) + '">' + hourLabel(slotHr, prefs.hour12) + "</div>");
      }

      return (
        '<article class="tz-card' + (idx === 0 ? " tz-card--ref" : "") + '" data-id="' + esc(z.id) + '">' +
          '<div class="tz-card__top">' +
            '<div class="tz-card__left">' +
              '<div class="tz-card__label-row">' +
                '<input class="tz-label-input" type="text" data-tz-label value="' + esc(z.label) + '" aria-label="Label for ' + esc(z.tz) + '" maxlength="40">' +
                dayBadge +
              '</div>' +
              '<span class="tz-iana">' + esc(z.tz) + " · " + esc(p.tzName) + "</span>" +
            '</div>' +
            '<div class="tz-card__right">' +
              '<div class="tz-time-block">' +
                '<div class="tz-time">' + esc(formatTime(refMoment, z.tz, prefs.hour12)) + "</div>" +
                '<div class="tz-date">' + esc(formatDateShort(refMoment, z.tz)) + "</div>" +
              '</div>' +
              '<div class="tz-card__controls">' +
                '<button type="button" class="icon-tool" data-action="up" ' + (idx === 0 ? "disabled" : "") + ' title="Move up" aria-label="Move ' + esc(z.label) + ' up">&uarr;</button>' +
                '<button type="button" class="icon-tool" data-action="down" ' + (idx === zones.length - 1 ? "disabled" : "") + ' title="Move down" aria-label="Move ' + esc(z.label) + ' down">&darr;</button>' +
                '<button type="button" class="icon-tool" data-action="remove" ' + (zones.length <= 1 ? "disabled" : "") + ' title="Unpin zone" aria-label="Unpin ' + esc(z.label) + '">&times;</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="tz-strip" aria-hidden="true">' +
            hoursHtml.join("") +
            '<div class="tz-marker" style="left:' + markerPct + '%"></div>' +
          '</div>' +
        '</article>'
      );
    }).join("");
  }

  function renderPresets() {
    var localTz = getLocalTz();
    var list = [{ label: "Local (" + prettyCity(localTz) + ")", tz: localTz }].concat(PRESETS);
    els.presets.innerHTML = list.map(function (p) {
      return '<button type="button" class="preset-btn" data-add-tz="' + esc(p.tz) + '" data-add-label="' + esc(p.label.replace(/^Local \((.+)\)$/, "$1")) + '">+ ' + esc(p.label) + "</button>";
    }).join("");
  }

  function renderPicker() {
    var q = els.search.value.trim().toLowerCase();
    var matches = allZones.filter(function (tz) {
      return !q || tz.toLowerCase().indexOf(q) !== -1 || prettyCity(tz).toLowerCase().indexOf(q) !== -1;
    }).slice(0, 36);

    els.pickerResults.innerHTML = matches.map(function (tz) {
      return '<button type="button" class="tz-pick-item" data-add-tz="' + esc(tz) + '">' + esc(tz) + "</button>";
    }).join("");
  }

  function addZone(tz, label) {
    if (!isValidTz(tz)) return;
    if (zones.some(function (z) { return z.tz === tz; })) {
      showToast(prettyCity(tz) + " is already pinned");
      return;
    }
    zones.push({ id: uid(), tz: tz, label: label || prettyCity(tz) });
    saveState();
    render();
    showToast("Pinned " + (label || prettyCity(tz)));
  }

  function buildSummary() {
    var refMoment = getRefDate();
    var refParts = getParts(refMoment, zones[0].tz);
    var lines = ["Meeting Time Summary (" + formatDateShort(refMoment, zones[0].tz) + ")"];
    zones.forEach(function (z) {
      var p = getParts(refMoment, z.tz);
      var diff = dayDiff(refParts.dateKey, p.dateKey);
      var dayNote = diff > 0 ? " (+" + diff + "d)" : (diff < 0 ? " (" + diff + "d)" : "");
      lines.push("• " + z.label + ": " + formatTime(refMoment, z.tz, prefs.hour12) + " " + p.tzName + " — " + formatDateShort(refMoment, z.tz) + dayNote);
    });
    return lines.join("\n");
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast("Meeting summary copied"); }, function () { fallbackCopy(text); });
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
    try { document.execCommand("copy"); showToast("Meeting summary copied"); } catch (_) {}
    document.body.removeChild(ta);
  }

  function bindEvents() {
    els.fmt12.addEventListener("click", function () { prefs.hour12 = true; saveState(); render(); });
    els.fmt24.addEventListener("click", function () { prefs.hour12 = false; saveState(); render(); });

    els.nowBtn.addEventListener("click", function () {
      resetToNow();
      render();
      showToast("Reset to current time");
    });

    els.copyBtn.addEventListener("click", function () {
      copyText(buildSummary());
    });

    els.date.addEventListener("change", function () {
      if (els.date.value) {
        refDateStr = els.date.value;
        render();
      }
    });

    els.slider.addEventListener("input", function () {
      scrubMinutes = Number(els.slider.value) || 0;
      render();
    });

    els.workStart.addEventListener("change", function () {
      prefs.workStart = Number(els.workStart.value);
      saveState();
      render();
    });

    els.workEnd.addEventListener("change", function () {
      prefs.workEnd = Number(els.workEnd.value);
      saveState();
      render();
    });

    els.zonesList.addEventListener("input", function (e) {
      if (!e.target.hasAttribute("data-tz-label")) return;
      var card = e.target.closest(".tz-card[data-id]");
      if (!card) return;
      var z = zones.find(function (x) { return x.id === card.getAttribute("data-id"); });
      if (!z) return;
      z.label = e.target.value;
      saveState();
    });

    els.zonesList.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-action]");
      if (!btn) return;
      var card = btn.closest(".tz-card[data-id]");
      if (!card) return;
      var idx = zones.findIndex(function (x) { return x.id === card.getAttribute("data-id"); });
      if (idx === -1) return;
      var action = btn.getAttribute("data-action");
      if (action === "up" && idx > 0) {
        var t = zones[idx - 1]; zones[idx - 1] = zones[idx]; zones[idx] = t;
      } else if (action === "down" && idx < zones.length - 1) {
        var t2 = zones[idx + 1]; zones[idx + 1] = zones[idx]; zones[idx] = t2;
      } else if (action === "remove" && zones.length > 1) {
        zones.splice(idx, 1);
      }
      saveState();
      render();
    });

    els.search.addEventListener("input", renderPicker);

    var handleAdd = function (e) {
      var btn = e.target.closest("[data-add-tz]");
      if (!btn) return;
      addZone(btn.getAttribute("data-add-tz"), btn.getAttribute("data-add-label"));
    };
    els.presets.addEventListener("click", handleAdd);
    els.pickerResults.addEventListener("click", handleAdd);
  }

  function init() {
    els = {
      fmt12: document.getElementById("tz-fmt-12"),
      fmt24: document.getElementById("tz-fmt-24"),
      nowBtn: document.getElementById("tz-now-btn"),
      copyBtn: document.getElementById("tz-copy-btn"),
      date: document.getElementById("tz-date"),
      workStart: document.getElementById("tz-work-start"),
      workEnd: document.getElementById("tz-work-end"),
      refLabel: document.getElementById("tz-ref-label"),
      sliderReadout: document.getElementById("tz-slider-readout"),
      slider: document.getElementById("tz-slider"),
      overlapBanner: document.getElementById("tz-overlap-banner"),
      zoneCount: document.getElementById("tz-zone-count"),
      zonesList: document.getElementById("tz-zones-list"),
      presets: document.getElementById("tz-presets"),
      search: document.getElementById("tz-search"),
      pickerResults: document.getElementById("tz-picker-results"),
      toast: document.getElementById("tz-toast")
    };

    initZonesList();
    loadState();
    populateWorkSelects();
    resetToNow();
    renderPresets();
    renderPicker();
    bindEvents();
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
