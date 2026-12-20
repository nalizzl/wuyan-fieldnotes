(function () {
  var KEY = "wuyan_aurora_theme_v2";
  var COLORS = {
    noel: { dark: "#101714", light: "#f4f2ec" },
    aurora: { dark: "#151413", light: "#f1f0ee" },
    dusk: { dark: "#17121a", light: "#f2eff1" },
    sunset: { dark: "#171514", light: "#f2f1ef" },
    rose: { dark: "#15111a", light: "#f4f0f2" }
  };
  var preset = "noel";
  var mode = "dark";
  var motion = "on";
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && COLORS[parsed.preset]) preset = parsed.preset;
      if (parsed && parsed.mode === "light") mode = "light";
      if (parsed && parsed.auroraMotion === false) motion = "off";
    }
  } catch (e) {}
  var root = document.documentElement;
  root.dataset.theme = preset;
  root.dataset.mode = mode;
  root.dataset.auroraMotion = motion;
  function syncMeta() {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && COLORS[preset]) {
      meta.setAttribute("content", COLORS[preset][mode]);
    }
  }
  syncMeta();
  window.addEventListener("storage", function (ev) {
    if (ev.key !== KEY || !ev.newValue) return;
    try {
      var next = JSON.parse(ev.newValue);
      if (next && COLORS[next.preset]) preset = next.preset;
      mode = next && next.mode === "light" ? "light" : "dark";
      motion = next && next.auroraMotion === false ? "off" : "on";
      root.dataset.theme = preset;
      root.dataset.mode = mode;
      root.dataset.auroraMotion = motion;
      syncMeta();
    } catch (e) {}
  });
})();
