// Applies the saved colour theme before the first paint. Loaded synchronously
// from <head>: an inline script would be blocked by the panel's CSP.
(function () {
  try {
    document.documentElement.dataset.theme = localStorage.getItem('sc-panel-theme') || 'dark';
  } catch (_) {
    document.documentElement.dataset.theme = 'dark';
  }
})();
