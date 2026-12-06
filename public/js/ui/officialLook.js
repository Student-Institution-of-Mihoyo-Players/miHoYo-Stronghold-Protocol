// ui/officialLook.js — whether an official-art theme is on (html[data-sp-official], set by shared/uiTheme.js applyThemeTo).
// The built-in Currency Wars look draws text titles; only under an official-art theme does an installed season's extracted
// art (the regulation entry still, its title lockup) stand in for them (screens/title.js, screens/lobby.js).
import { useEffect, useState } from '../../vendor/hooks.module.js';

/** @returns {boolean} */
export function officialLook() {
  try {
    return document.documentElement.hasAttribute('data-sp-official');
  } catch {
    return false;
  }
}

/** The flag, re-rendering when a theme change sets or clears it. */
export function useOfficialLook() {
  const [on, setOn] = useState(officialLook);
  useEffect(() => {
    if (typeof MutationObserver !== 'function') return undefined;
    const mo = new MutationObserver(() => setOn(officialLook()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sp-official'] });
    // a theme applied between the first render and this effect: read the flag again now that the observer is on
    setOn(officialLook());
    return () => mo.disconnect();
  }, []);
  return on;
}
