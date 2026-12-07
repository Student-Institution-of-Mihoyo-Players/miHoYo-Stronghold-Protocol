// ui/hudLayout.js — which HUD layout is on: the built-in one (Currency Wars' places, css/screens/game-astral.css
// "the HUD layout": .gm__hud { --hud-layout: side }) or the original strip layout an official-art theme keeps. No imports:
// the camera (ui/fieldHost.js), the panel docks (screens/game.js) and the leader ranking (ui/leaderRank.js) all read it.

/** Whether the HUD layer is in the built-in side layout. */
export function sideLayout() {
  try {
    const hud = document.querySelector('.gm__hud');
    return !!hud && getComputedStyle(hud).getPropertyValue('--hud-layout').trim() === 'side';
  } catch {
    return false;
  }
}

/**
 * Calls `onChange(side)` whenever the layout flips: a theme change sets or clears html[data-sp-official] (shared/uiTheme.js
 * applyThemeTo) or swaps the theme attributes, and the CSS moves the HUD without any element resizing — so nothing else
 * would re-frame the camera or re-dock the panels. Returns the unsubscribe.
 * @param {(side: boolean) => void} onChange
 */
export function watchHudLayout(onChange) {
  if (typeof MutationObserver !== 'function' || typeof document === 'undefined') return () => {};
  let last = sideLayout();
  const mo = new MutationObserver(() => {
    const now = sideLayout();
    if (now !== last) {
      last = now;
      onChange(now);
    }
  });
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-sp-official', 'data-sp-theme', 'data-sp-slot'],
  });
  return () => mo.disconnect();
}
