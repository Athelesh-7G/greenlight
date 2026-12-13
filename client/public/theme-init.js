// B7/B9/B10: apply the theme before the first paint (no flash of the wrong theme). One storage key, 'gl-theme':
// 'light' | 'dark' | 'system'. Nothing stored means LIGHT (DEC-410; was SYSTEM, DEC-156). 'system' follows prefers-color-scheme. The RESOLVED theme
// always goes on <html data-theme> with color-scheme, so every page, framed pane and menu shares one theme.
// localStorage can throw (privacy modes), hence try/catch. Same-origin file: allowed by the CSP (script-src 'self').
(function () {
  var choice = 'light';
  try {
    var t = window.localStorage.getItem('gl-theme');
    if (t === 'dark' || t === 'system' || t === 'light') choice = t;
  } catch (e) {
    /* no storage: light */
  }
  var dark = choice === 'dark' || (choice === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var root = document.documentElement;
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  root.setAttribute('data-theme-choice', choice);
  root.style.colorScheme = dark ? 'dark' : 'light';
})();
