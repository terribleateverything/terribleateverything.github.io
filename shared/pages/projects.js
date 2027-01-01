/* Projects directory: search, category chips, show-planned toggle, pinned favorites. */
(function () {
  var state = {
    query: "",
    category: "All",
    showPlanned: true,
    pinned: []
  };

  var projects = [];
  var categories = [];

  var els = {};

  function isPlannedLike(project) {
    return project.status !== "live";
  }

  function loadState() {
    var storedShow = window.TAE.safeGet("tae_show_planned");
    if (storedShow === "true" || storedShow === "false") {
      state.showPlanned = storedShow === "true";
    }
    state.pinned = window.TAE.readPinned();
  }

  function saveShowPlanned() {
    window.TAE.safeSet("tae_show_planned", state.showPlanned ? "true" : "false");
  }

  function togglePin(slug) {
    var idx = state.pinned.indexOf(slug);
    if (idx >= 0) {
      state.pinned.splice(idx, 1);
    } else {
      state.pinned.unshift(slug);
    }
    window.TAE.writePinned(state.pinned);
    render();
  }

  function matches(project) {
    if (!state.showPlanned && isPlannedLike(project)) return false;
    if (state.category !== "All" && project.category !== state.category) return false;

    if (state.query) {
      var q = state.query.toLowerCase();
      var haystack = [
        project.name,
        project.slug,
        project.category,
        project.description,
        (project.tags || []).join(" ")
      ].join(" ").toLowerCase();
      if (haystack.indexOf(q) === -1) return false;
    }

    return true;
  }

  function renderSummary() {
    var liveCount = projects.filter(function (p) { return p.status === "live"; }).length;
    var plannedCount = projects.length - liveCount;
    els.summary.textContent = liveCount + " live · " + plannedCount + " planned / reserved";
  }

  function renderChips() {
    var counts = { All: 0 };
    categories.forEach(function (c) { counts[c] = 0; });

    projects.forEach(function (p) {
      if (!state.showPlanned && isPlannedLike(p)) return;
      counts.All += 1;
      counts[p.category] = (counts[p.category] || 0) + 1;
    });

    var allCats = ["All"].concat(categories);
    els.chips.innerHTML = allCats.map(function (cat) {
      var active = state.category === cat;
      var count = counts[cat] || 0;
      return (
        '<button type="button" class="filter-chip" data-category="' + window.TAE.escapeHtml(cat) + '"' +
          ' aria-pressed="' + (active ? "true" : "false") + '">' +
          '<span>' + window.TAE.escapeHtml(cat) + '</span>' +
          '<span class="filter-chip__count">' + count + '</span>' +
        '</button>'
      );
    }).join("");
  }

  function render() {
    renderSummary();
    renderChips();

    var hasQuery = state.query.length > 0;
    els.searchWrap.classList.toggle("has-value", hasQuery);
    els.searchClear.hidden = !hasQuery;
    els.showPlannedToggle.checked = state.showPlanned;

    var visible = projects.filter(matches);
    var pinnedSet = {};
    state.pinned.forEach(function (s) { pinnedSet[s] = true; });

    var pinnedItems = projects.filter(function (p) {
      return pinnedSet[p.slug] && matches(p);
    });

    // Pinned section (respects current filters too)
    if (pinnedItems.length > 0) {
      els.pinnedSection.hidden = false;
      els.pinnedCount.textContent = pinnedItems.length + " saved";
      els.pinnedGrid.innerHTML = pinnedItems.map(function (p) {
        return window.TAE.renderProjectCard(p, { showPin: true, isPinned: true });
      }).join("");
    } else {
      els.pinnedSection.hidden = true;
      els.pinnedGrid.innerHTML = "";
    }

    // All matching projects
    els.resultsCount.textContent = visible.length + " of " + projects.length;
    if (visible.length > 0) {
      els.emptyState.hidden = true;
      els.grid.hidden = false;
      els.grid.innerHTML = visible.map(function (p) {
        return window.TAE.renderProjectCard(p, { showPin: true, isPinned: Boolean(pinnedSet[p.slug]) });
      }).join("");
    } else {
      els.grid.hidden = true;
      els.grid.innerHTML = "";
      els.emptyState.hidden = false;

      if (!state.showPlanned) {
        els.emptyTitle.textContent = "No live tools yet";
        els.emptyBody.textContent = "Planned utilities are currently hidden. Turn \"Show planned\" back on to browse the roadmap.";
        els.emptyShowPlanned.hidden = false;
      } else {
        els.emptyTitle.textContent = "No matching projects";
        els.emptyBody.textContent = "Try a different search term or clear your active category filter.";
        els.emptyShowPlanned.hidden = true;
      }
    }
  }

  function resetFilters() {
    state.query = "";
    state.category = "All";
    state.showPlanned = true;
    saveShowPlanned();
    els.searchInput.value = "";
    render();
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", function () {
      state.query = els.searchInput.value.trim();
      render();
    });

    els.searchClear.addEventListener("click", function () {
      state.query = "";
      els.searchInput.value = "";
      render();
      els.searchInput.focus();
    });

    els.showPlannedToggle.addEventListener("change", function () {
      state.showPlanned = els.showPlannedToggle.checked;
      saveShowPlanned();
      render();
    });

    els.chips.addEventListener("click", function (e) {
      var chip = e.target.closest(".filter-chip[data-category]");
      if (!chip) return;
      state.category = chip.getAttribute("data-category");
      render();
    });

    function handlePinClick(e) {
      var btn = e.target.closest(".pin-btn[data-pin-slug]");
      if (!btn) return;
      togglePin(btn.getAttribute("data-pin-slug"));
    }

    els.grid.addEventListener("click", handlePinClick);
    els.pinnedGrid.addEventListener("click", handlePinClick);

    els.emptyReset.addEventListener("click", resetFilters);
    els.emptyShowPlanned.addEventListener("click", function () {
      state.showPlanned = true;
      saveShowPlanned();
      render();
    });

    // Press "/" anywhere outside an input to jump to search
    document.addEventListener("keydown", function (e) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      var tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      e.preventDefault();
      els.searchInput.focus();
    });

    // Cross-tab sync for pins & show-planned preference
    window.addEventListener("storage", function (e) {
      if (e.key === "tae_pinned_projects" || e.key === "tae_show_planned") {
        loadState();
        render();
      }
    });
  }

  function init() {
    if (!window.TAE || !window.TAE_PROJECTS) return;

    els = {
      summary: document.getElementById("dir-summary"),
      searchWrap: document.querySelector(".search-field"),
      searchInput: document.getElementById("project-search"),
      searchClear: document.getElementById("search-clear"),
      showPlannedToggle: document.getElementById("show-planned-toggle"),
      chips: document.getElementById("category-chips"),
      pinnedSection: document.getElementById("pinned-section"),
      pinnedCount: document.getElementById("pinned-count"),
      pinnedGrid: document.getElementById("pinned-grid"),
      resultsCount: document.getElementById("results-count"),
      grid: document.getElementById("projects-grid"),
      emptyState: document.getElementById("empty-state"),
      emptyTitle: document.getElementById("empty-title"),
      emptyBody: document.getElementById("empty-body"),
      emptyShowPlanned: document.getElementById("empty-show-planned"),
      emptyReset: document.getElementById("empty-reset")
    };

    projects = window.TAE_PROJECTS.slice();
    var seen = {};
    categories = [];
    projects.forEach(function (p) {
      if (!seen[p.category]) {
        seen[p.category] = true;
        categories.push(p.category);
      }
    });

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
