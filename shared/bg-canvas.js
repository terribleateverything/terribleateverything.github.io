/* Lightweight layered CSS nebula + DPR-capped canvas starfield.
 * - Desktop: gentle drifting stars + subtle eased pointer parallax.
 * - Mobile / coarse pointer / small screen: fewer stars, ~30fps cap, no parallax.
 * - Respects data-fx="off" and pauses automatically when the tab is hidden.
 */
(function () {
  var bgEl = null;
  var canvas = null;
  var ctx = null;
  var stars = [];
  var rafId = null;
  var running = false;
  var lastFrameTime = 0;
  var width = 0;
  var height = 0;
  var dpr = 1;
  var starRgb = "236, 229, 255";
  var pointerX = 0;
  var pointerY = 0;
  var targetPointerX = 0;
  var targetPointerY = 0;
  var isMobile = false;
  var resizeTimer = null;

  function detectMobile() {
    var narrow = window.innerWidth <= 768;
    var coarse = false;
    try {
      coarse = window.matchMedia("(pointer: coarse)").matches;
    } catch (_) {}
    return narrow || coarse;
  }

  function readStarColor() {
    try {
      var val = getComputedStyle(document.documentElement).getPropertyValue("--star-rgb").trim();
      if (val) starRgb = val;
    } catch (_) {}
  }

  function createStars() {
    var count = isMobile ? 42 : Math.min(125, Math.max(75, Math.floor((width * height) / 14500)));
    stars = [];
    for (var i = 0; i < count; i++) {
      var depth = Math.random(); // 0 = far, 1 = close
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.55 + depth * (isMobile ? 1.05 : 1.35),
        alpha: 0.22 + depth * 0.55,
        twinkleSpeed: 0.0007 + Math.random() * 0.0018,
        twinklePhase: Math.random() * Math.PI * 2,
        driftX: (0.006 + depth * 0.016) * (Math.random() > 0.35 ? 1 : -0.6),
        driftY: -(0.008 + depth * 0.022),
        depth: depth
      });
    }
  }

  function resize() {
    if (!canvas || !ctx) return;
    isMobile = detectMobile();
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    createStars();
    if (!running && isFxEnabled()) {
      drawFrame(performance.now(), 0);
    }
  }

  function isFxEnabled() {
    return document.documentElement.getAttribute("data-fx") !== "off";
  }

  function drawFrame(now, dt) {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    // Smooth pointer parallax easing (desktop only)
    if (!isMobile) {
      var ease = 0.06;
      pointerX += (targetPointerX - pointerX) * ease;
      pointerY += (targetPointerY - pointerY) * ease;
    } else {
      pointerX = 0;
      pointerY = 0;
    }

    var isLight = document.documentElement.getAttribute("data-theme") === "daylight";
    var baseOpacityScale = isLight ? 0.42 : 1;

    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      if (dt > 0) {
        s.x += s.driftX * dt * 0.6;
        s.y += s.driftY * dt * 0.6;
        if (s.y < -6) {
          s.y = height + 6;
          s.x = Math.random() * width;
        }
        if (s.x < -6) s.x = width + 6;
        if (s.x > width + 6) s.x = -6;
      }

      var twinkle = 0.68 + 0.32 * Math.sin(now * s.twinkleSpeed + s.twinklePhase);
      var a = s.alpha * twinkle * baseOpacityScale;
      var offsetX = pointerX * (s.depth * 22);
      var offsetY = pointerY * (s.depth * 22);

      var px = s.x + offsetX;
      var py = s.y + offsetY;

      ctx.beginPath();
      ctx.arc(px, py, s.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(" + starRgb + ", " + a.toFixed(3) + ")";
      ctx.fill();

      // Subtle soft halo for a few closest stars on desktop
      if (!isMobile && s.depth > 0.84) {
        ctx.beginPath();
        ctx.arc(px, py, s.r * 3.1, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(" + starRgb + ", " + (a * 0.14).toFixed(3) + ")";
        ctx.fill();
      }
    }
  }

  function tick(now) {
    if (!running) return;
    rafId = window.requestAnimationFrame(tick);

    var minInterval = isMobile ? 33 : 16; // ~30fps cap on mobile, ~60fps on desktop
    var dt = now - lastFrameTime;
    if (dt < minInterval) return;

    // Clamp large pauses (e.g. after switching browser tabs)
    var safeDt = Math.min(dt, 80);
    lastFrameTime = now;
    drawFrame(now, safeDt);
  }

  function start() {
    if (running || !isFxEnabled() || document.hidden) return;
    readStarColor();
    running = true;
    lastFrameTime = performance.now();
    rafId = window.requestAnimationFrame(tick);
  }

  function stop(clearCanvas) {
    running = false;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (clearCanvas && ctx) {
      ctx.clearRect(0, 0, width, height);
    }
  }

  function sync() {
    readStarColor();
    if (isFxEnabled() && !document.hidden) {
      start();
    } else {
      stop(!isFxEnabled());
    }
  }

  function onPointerMove(e) {
    if (isMobile || !running) return;
    targetPointerX = (e.clientX / Math.max(1, width) - 0.5) * -1;
    targetPointerY = (e.clientY / Math.max(1, height) - 0.5) * -1;
  }

  function onPointerLeave() {
    targetPointerX = 0;
    targetPointerY = 0;
  }

  function mount() {
    if (bgEl) return;
    bgEl = document.createElement("div");
    bgEl.className = "tae-bg";
    bgEl.setAttribute("aria-hidden", "true");
    bgEl.innerHTML =
      '<div class="tae-bg__nebula"></div>' +
      '<canvas class="tae-bg__canvas"></canvas>' +
      '<div class="tae-bg__vignette"></div>';

    document.body.insertBefore(bgEl, document.body.firstChild);
    canvas = bgEl.querySelector(".tae-bg__canvas");
    if (canvas && canvas.getContext) {
      ctx = canvas.getContext("2d", { alpha: true });
    }

    resize();
    sync();

    window.addEventListener("resize", function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 150);
    }, { passive: true });

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave, { passive: true });
    document.addEventListener("visibilitychange", sync);

    // Observe data-theme / data-fx attribute updates
    if (typeof MutationObserver !== "undefined") {
      var obs = new MutationObserver(sync);
      obs.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme", "data-fx"]
      });
    }
  }

  window.TAE_BG = { mount: mount, sync: sync };
})();
