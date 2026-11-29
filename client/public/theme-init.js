// B7: apply the saved theme choice before the first paint (no flash of the wrong theme). "system" (or nothing saved)
// leaves <html> without data-theme, so the CSS prefers-color-scheme rule decides. localStorage can throw (privacy
// modes), hence try/catch. Same-origin file: allowed by the CSP (script-src 'self'), no inline script needed.
(function () {
  try {
    var t = window.localStorage.getItem('gl-theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) {
    /* no storage: follow the system */
  }
})();
