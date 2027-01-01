/* Homepage behavior: typing status rotator + featured project cards. */
(function () {
  var STATUSES = [
    "vibe coding AI slop",
    "procrastinating",
    "breaking CSS at 2am",
    "googling how to center a div",
    "pretending to know JavaScript",
    "adding one more side project"
  ];

  var textEl = null;
  var btnEl = null;
  var timer = null;
  var statusIndex = 0;
  var charIndex = STATUSES[0].length;
  var phase = "pause"; // "typing" | "pause" | "deleting" | "between"

  function isFxEnabled() {
    return document.documentElement.getAttribute("data-fx") !== "off";
  }

  function updateAria(phrase) {
    if (!btnEl) return;
    btnEl.setAttribute("aria-label", "Current status: " + phrase + ". Click to cycle.");
  }

  function clearTimer() {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  function schedule(delay) {
    clearTimer();
    if (!isFxEnabled() || document.hidden) return;
    timer = window.setTimeout(step, delay);
  }

  function step() {
    if (!textEl || !isFxEnabled() || document.hidden) return;

    var target = STATUSES[statusIndex];

    if (phase === "typing") {
      charIndex += 1;
      textEl.textContent = target.slice(0, charIndex);
      if (charIndex >= target.length) {
        updateAria(target);
        phase = "pause";
        schedule(1900);
      } else {
        var jitter = Math.floor(Math.random() * 42);
        schedule(46 + jitter);
      }
      return;
    }

    if (phase === "pause") {
      phase = "deleting";
      schedule(260);
      return;
    }

    if (phase === "deleting") {
      charIndex -= 1;
      textEl.textContent = target.slice(0, Math.max(0, charIndex));
      if (charIndex <= 0) {
        phase = "between";
        statusIndex = (statusIndex + 1) % STATUSES.length;
        schedule(320);
      } else {
        schedule(26 + Math.floor(Math.random() * 18));
      }
      return;
    }

    if (phase === "between") {
      phase = "typing";
      charIndex = 0;
      schedule(90);
    }
  }

  function syncTyper() {
    clearTimer();
    if (!textEl) return;

    if (!isFxEnabled()) {
      // Show a clean static status when FX is turned off or reduced motion is set
      var staticPhrase = STATUSES[statusIndex];
      charIndex = staticPhrase.length;
      textEl.textContent = staticPhrase;
      updateAria(staticPhrase);
      phase = "pause";
      return;
    }

    if (!document.hidden) {
      if (phase === "pause") {
        schedule(1600);
      } else {
        schedule(120);
      }
    }
  }

  function initTyper() {
    textEl = document.getElementById("status-typer-text");
    btnEl = document.getElementById("status-typer");
    if (!textEl || !btnEl) return;

    btnEl.addEventListener("click", function () {
      clearTimer();
      statusIndex = (statusIndex + 1) % STATUSES.length;
      if (!isFxEnabled()) {
        var next = STATUSES[statusIndex];
        charIndex = next.length;
        textEl.textContent = next;
        updateAria(next);
        return;
      }
      charIndex = 0;
      textEl.textContent = "";
      phase = "typing";
      updateAria(STATUSES[statusIndex]);
      schedule(60);
    });

    document.addEventListener("visibilitychange", syncTyper);
    if (window.TAE && typeof window.TAE.onChange === "function") {
      window.TAE.onChange(syncTyper);
    }

    syncTyper();
  }

  function renderFeatured() {
    var grid = document.getElementById("featured-grid");
    var viewAll = document.getElementById("view-all-link");
    if (!grid || !window.TAE_PROJECTS || !window.TAE) return;

    var all = window.TAE_PROJECTS;
    var featured = all.filter(function (p) { return p.featured; }).slice(0, 4);
    grid.innerHTML = featured.map(function (project) {
      return window.TAE.renderProjectCard(project, { showPin: false });
    }).join("");

    if (viewAll) {
      var label = viewAll.querySelector("span");
      if (label) label.textContent = "View all " + all.length + " projects";
    }
  }

  function init() {
    initTyper();
    renderFeatured();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
