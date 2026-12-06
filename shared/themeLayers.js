// shared/themeLayers.js — the custom properties several sources write on one root, composed (docs/UI-STYLE.md §2).
// The interface theme (a pack or a preset, shared/uiTheme.js applyThemeTo) and the player's cosmetic plugins
// (public/js/themeVars.js) both write tokens on <html>. Each writes its own layer here, and the root shows the
// top-most layer that sets a property. Clearing a layer restores what the layer below set, never the stylesheet
// default while a lower layer still sets it.
// No Node builtin and no DOM: a root is anything with style.setProperty / removeProperty (tests use a fake).

/** Bottom first: a plugin's token wins over the theme's. */
export const THEME_LAYERS = Object.freeze(['theme', 'plugins']);

/** @type {WeakMap<object, { layers: Map<string, Record<string, string>>, shown: Map<string, string> }>} */
const state = new WeakMap();

/**
 * Replace one layer's properties on `root` and write what changed.
 * @param {{ style: { setProperty: Function, removeProperty: Function } }} root
 * @param {'theme' | 'plugins'} layer
 * @param {Record<string, string>} props the layer's whole set (empty clears it)
 * @returns {Set<string>} the names this layer now sets
 */
export function setThemeLayer(root, layer, props) {
  if (!THEME_LAYERS.includes(layer)) throw new Error(`unknown theme layer ${layer}`);
  let st = state.get(root);
  if (!st) {
    st = { layers: new Map(), shown: new Map() };
    state.set(root, st);
  }
  st.layers.set(layer, { ...props });
  /** @type {Map<string, string>} */
  const next = new Map();
  for (const name of THEME_LAYERS) for (const [k, v] of Object.entries(st.layers.get(name) || {})) next.set(k, v);
  for (const k of st.shown.keys()) if (!next.has(k)) root.style.removeProperty(k);
  for (const [k, v] of next) if (st.shown.get(k) !== v) root.style.setProperty(k, v);
  st.shown = next;
  return new Set(Object.keys(props));
}
