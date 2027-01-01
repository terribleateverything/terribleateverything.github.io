/* Synchronous head bootstrap: sets data-theme & data-fx before first paint
 * so pages never flash the wrong theme on reload or cross-page navigation.
 */
(function () {
  var VALID_THEMES = { nebula: 1, daylight: 1, midnight: 1, ember: 1 };
  var theme = "nebula";
  var fx = "on";

  try {
    var storedTheme = window.localStorage.getItem("tae_theme");
    if (storedTheme && VALID_THEMES[storedTheme]) {
      theme = storedTheme;
    }
  } catch (_) {}

  var prefersReduced = false;
  try {
    prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (_) {}

  try {
    var storedFx = window.localStorage.getItem("tae_fx");
    if (storedFx === "on" || storedFx === "off") {
      fx = storedFx;
    } else if (prefersReduced) {
      fx = "off";
    }
  } catch (_) {
    if (prefersReduced) fx = "off";
  }

  var root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-fx", fx);
  root.style.colorScheme = theme === "daylight" ? "light" : "dark";
})();
