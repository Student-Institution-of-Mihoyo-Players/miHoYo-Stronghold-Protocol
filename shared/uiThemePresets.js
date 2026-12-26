// shared/uiThemePresets.js — built-in colour presets of the interface (docs/THEMES.md, docs/UI-STYLE.md).
// The built-in look (public/css/theme.css :root) is the Astral palette. A preset repaints the same role tokens and
// nothing else: shapes, layout and art stay the built-in ones. No Node builtin: the page and the tests share it.

/**
 * Built-in presets live in their own namespace, `preset:<name>`. An imported pack's id is [a-z0-9_-] only
 * (shared/uiTheme.js), so a preset can never shadow a pack this browser already stored, whatever its id.
 */
export const PRESET_PREFIX = 'preset:';

/** The preset id of the original look. */
export const CLASSIC_ID = 'preset:classic';

/** Every built-in preset id (the uiTheme setting keeps these as well as stored pack ids). */
export const PRESET_IDS = Object.freeze([CLASSIC_ID]);

/** @param {unknown} id */
export const isPresetId = (id) => typeof id === 'string' && PRESET_IDS.includes(id);

/**
 * Stronghold Terminal (Classic): the 0.4 palette, research 06 §12 (near-black green-grey, mint accents, gold prices).
 * Every colour role of public/css/theme.css has a value here (test/ui/theme-tokens.test.js).
 */
export const CLASSIC_TOKENS = Object.freeze({
  '--bg-0': '#0c0f0e',
  '--bg-1': '#141816',
  '--bg-2': '#1e2421',
  '--bg-3': '#252c29',
  '--bg-4': '#2d3632',
  '--bg-glass': 'rgba(16, 20, 18, .82)',
  '--line': '#2f3a35',
  '--line-2': '#3e4b45',
  '--line-3': '#58675f',
  '--paper': '#eef2f1',
  '--paper-2': '#c3cbc7',
  // the 0.4 frames: hairlines were --line, a hovered edge the dark mint
  '--rim': '#2f3a35',
  '--rim-hi': '#2a9e7f',
  // the 0.4 primary button: mint with dark ink
  '--action': '#4ed8af',
  '--text-on-action': '#06110d',
  // the 0.4 Ready button: mint
  '--commit': '#4ed8af',
  '--commit-hi': '#59f4ca',
  '--text-on-commit': '#06110d',
  '--accent-300': '#8ff0d2',
  '--accent-400': '#59f4ca',
  '--accent-500': '#4ed8af',
  '--accent-600': '#35d8b4',
  '--accent-glow': '#17f9b7',
  '--accent-700': '#2a9e7f',
  '--accent-800': '#145443',
  '--accent-900': '#0d2c24',
  '--gold': '#ffc600',
  '--gold-2': '#f2bd3e',
  '--amber': '#f6a329',
  '--orange': '#e85a1a',
  '--orange-hi': '#ff7a33',
  '--red': '#e73118',
  '--red-abyss': '#ff0024',
  '--red-premium': '#ff5454',
  '--info': '#9fd4ff',
  '--info-900': '#14283a',
  '--ko-cyan': '#38e8ff',
  '--ko-fill': '#008fb7',
  '--text-hi': '#f2f2f2',
  '--text-md': '#c3cbc7',
  '--text-lo': '#8a948f',
  '--text-dim': '#5d6863',
  '--text-on-accent': '#06110d',
  '--text-on-paper': '#141816',
  '--diff-funny': '#f6a329',
  '--diff-normal': '#e85a1a',
  '--diff-hard': '#e73118',
  '--diff-abyss': '#ff0024',
  // sampled from the official tier chips (img_chess_level_1..6)
  '--tier-1': '#a8a8a8',
  '--tier-2': '#f2f2f2',
  '--tier-3': '#34e6b2',
  '--tier-4': '#34b8d8',
  '--tier-5': '#f8bf00',
  '--tier-6': '#f88000',
  // shopLevelDisplayDataDict
  '--lv-1': '#434343',
  '--lv-2': '#626654',
  '--lv-3': '#445760',
  '--lv-4': '#615b74',
  '--lv-5': '#6c5e41',
  '--lv-6': '#5d341e',
});

/** The Classic preset as a theme pack (shared/uiTheme.js themeDeclarations paints its tokens). */
export const CLASSIC_PACK = Object.freeze({
  id: CLASSIC_ID,
  rev: 1,
  preset: true,
  tokens: CLASSIC_TOKENS,
});

/**
 * The pack as painted. An official-art pack draws the original game's pictures, so the Classic palette goes under
 * it (its own tokens still win); any other pack, and none, is returned as it is.
 * @template {{ official?: boolean, officialPack?: boolean, tokens?: Record<string, string> } | null} P
 * @param {P} pack
 * @returns {P}
 */
export function withPresetBase(pack) {
  if (!pack || !(pack.official || pack.officialPack)) return pack;
  return { ...pack, tokens: { ...CLASSIC_TOKENS, ...(pack.tokens || {}) } };
}
