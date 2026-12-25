(function () {
  var root = document.documentElement, saved;
  try { saved = localStorage.getItem("oh-theme"); } catch (e) {}
  root.dataset.theme = saved || root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

  window.ohThemeSwitch = function (selector) {
    var buttons = document.querySelectorAll(selector);
    function sync() {
      buttons.forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.t === root.dataset.theme); });
    }
    buttons.forEach(function (b) {
      b.addEventListener("click", function () {
        root.dataset.theme = b.dataset.t;
        try { localStorage.setItem("oh-theme", b.dataset.t); } catch (e) {}
        sync();
      });
    });
    sync();
  };
})();
