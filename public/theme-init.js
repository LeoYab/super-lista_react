// Applies the saved (or OS-preferred) theme before first paint, so the page
// never flashes the wrong one. It lives in its own file, not inline in
// index.html, because the production CSP (script-src 'self') blocks inline
// scripts.
(function () {
  var theme;
  try {
    theme = localStorage.getItem('superlista_theme');
  } catch (e) { /* storage unavailable */ }
  if (theme !== 'dark' && theme !== 'light') {
    theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', theme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#12211a' : '#1f6b45');
})();
