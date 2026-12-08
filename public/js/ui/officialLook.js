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

/** @type {Set<(on: boolean) => void>} */
const listeners = new Set();
/** @type {MutationObserver | null} */
let sharedObserver = null;

function notifyOfficialLook() {
  const on = officialLook();
  for (const cb of [...listeners]) {
    if (listeners.has(cb)) cb(on);
  }
}

/**
 * Subscribe to `data-sp-official` changes using a single shared MutationObserver.
 * @param {(on: boolean) => void} fn
 * @returns {() => void}
 */
export function subscribeOfficialLook(fn) {
  listeners.add(fn);
  if (
    !sharedObserver &&
    typeof MutationObserver === 'function' &&
    typeof document !== 'undefined' &&
    document.documentElement
  ) {
    sharedObserver = new MutationObserver(notifyOfficialLook);
    sharedObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sp-official'] });
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0 && sharedObserver) {
      sharedObserver.disconnect();
      sharedObserver = null;
    }
  };
}

/** The flag, re-rendering when a theme change sets or clears it. */
export function useOfficialLook() {
  const [on, setOn] = useState(officialLook);
  useEffect(() => {
    const unsub = subscribeOfficialLook(setOn);
    // a theme applied between the first render and this effect: read the flag again now that the observer is on
    setOn(officialLook());
    return unsub;
  }, []);
  return on;
}
