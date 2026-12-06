// Static boot diagnostics: CSP allows external scripts, never inline event handlers.
// i18n-ignore-file: pre-module legacy-browser fallback, as public/index.html.
// Boot diagnostics (plain ES5: runs everywhere). A browser too old for the app says so instead of spinning forever:
// no ES modules (nomodule below), a module graph that cannot load (e.g. import maps: Safari / iOS < 16.4), or no
// boot after 9 s.
window.__spBootFail = function (why) {
  var e = document.getElementById('boot-err');
  if (!e || e.getAttribute('data-final')) return;
  var im;
  try {
    im = !!(window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('importmap'));
  } catch (_x) {
    im = false;
  }
  e.textContent =
    why === 'old' || !im
      ? 'Your browser version is too old to run this game. Please upgrade to iOS / iPadOS 16.4+ (Safari 16.4+), Chrome / Edge 90+, or Firefox 108+ and refresh.'
      : 'Failed to load game scripts. Please check your network connection and refresh the page.';
  e.setAttribute('data-final', '1');
};
// a module graph that fails to link (bare specifier without import-map support) reports here, not on the <script>
window.addEventListener('error', function (ev) {
  var b = document.getElementById('boot');
  if (!b || b.classList.contains('is-done')) return;
  if (/specifier|resolve|import|module/i.test(String(ev && ev.message))) window.__spBootFail('load');
});

// If modules never boot (very old browser / blocked script), explain instead of spinning forever.
setTimeout(function () {
  var b = document.getElementById('boot'),
    e = document.getElementById('boot-err');
  if (b && !b.classList.contains('is-done') && e && !e.textContent)
    e.textContent =
      'Taking longer than expected to load… If it remains unresponsive, please use the latest Chrome / Edge / Safari / Firefox and refresh.';
}, 9000);

document.addEventListener(
  'error',
  function (event) {
    if (event.target && event.target.id === 'sp-main') window.__spBootFail('load');
  },
  true,
);
