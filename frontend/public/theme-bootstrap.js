(function () {
  try {
    var t = JSON.parse(localStorage.getItem("theme") || "null");
    var mode = t && t.themeMode;
    if (mode === "system" || !mode) {
      mode = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    document.documentElement.setAttribute("data-theme", mode === "dark" ? "dark" : "light");
  } catch (e) {
    document.documentElement.setAttribute("data-theme", "light");
  }
})();
