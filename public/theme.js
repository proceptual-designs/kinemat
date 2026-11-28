// Set the theme before the first paint, so a dark-mode device never flashes the light theme
// (FR-SET-02). Same rules as src/lib/ui/theme.ts, which keeps it live afterwards.
(function () {
  try {
    var stored = localStorage.getItem('kinemat.theme');
    var m = function (q) { return window.matchMedia(q).matches; };
    var theme = stored === 'light' || stored === 'dark' || stored === 'contrast' ? stored
      : m('(prefers-contrast: more)') || m('(forced-colors: active)') ? 'contrast'
      : m('(prefers-color-scheme: dark)') ? 'dark' : 'light';
    if (theme !== 'light') document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    // no storage or matchMedia: light theme
  }
})();
