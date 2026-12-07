// The Astral title and lobby layer (public/css/screens/lobby-astral.css, docs/UI-STYLE.md §4): Currency Wars' lobby
// look on Stronghold Protocol's layout. It loads in page order, steps aside for an official-art theme, hides only
// decoration (fixed English captions, aria-hidden art) and keeps the season's labels readable on the sky.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { colourChannels } from '../../shared/plugins/theme.js';
import { CLASSIC_TOKENS } from '../../shared/uiThemePresets.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');
const RULES = [];
for (const m of strip(read('public/css/screens/lobby-astral.css')).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const decls = Object.fromEntries(
    [...m[2].matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map(([, p, v]) => [p.trim(), v.trim()]),
  );
  for (const sel of m[1]
    .split(/,(?![^(]*\))/)
    .map((s) => s.trim())
    .filter(Boolean))
    RULES.push({ sel, decls });
}
const ROOTV = {};
for (const block of strip(read('public/css/theme.css')).matchAll(/:root\s*\{([^}]+)\}/g)) {
  for (const [, n, v] of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) ROOTV[n] = v.trim();
}
const rule = (re) => {
  const r = RULES.find((x) => re.test(x.sel));
  assert.ok(r, `rule ${re}`);
  return r.decls;
};

test('the page loads the layer after the title / lobby sheets and before devices.css and the interface theme', () => {
  const html = read('public/index.html');
  const at = (p) => html.indexOf(`href="${p}"`);
  const layer = at('/css/screens/lobby-astral.css');
  assert.ok(layer > 0);
  for (const s of ['/css/screens/title.css', '/css/screens/lobby.css', '/css/screens/prematch-astral.css'])
    assert.ok(layer > at(s), s);
  assert.ok(layer < at('/css/devices.css') && layer < at('/css/ui-theme.css'));
});

test('every rule steps aside for an official-art theme', () => {
  assert.deepEqual(
    RULES.filter((r) => !r.sel.startsWith('html:not([data-sp-official])')).map((r) => r.sel),
    [],
  );
});

test('only decoration is hidden: fixed English captions, aria-hidden art, the season lettering and brackets', () => {
  const hidden = RULES.filter((r) => r.decls.display === 'none' || r.decls.visibility === 'hidden').map((r) =>
    r.sel.replace('html:not([data-sp-official]) ', ''),
  );
  const allowed = [
    /^\.title-bg > \.(title-reg|spa-backdrop|cross|title-bg__(art|glow|radar|target|ridges|ridge-art|haze))$/,
    /^\.title-screen > \.cross$/,
    /^\.hub-reg > \*$/,
    /^\.hub-bg > \.(hub-reg|spa-backdrop|hub-bg__(glow|ship|grid))$/,
    /^\.hub-radar$/,
    /^\.title-corner--tl$/,
    /^\.title-corner--tr \.micro$/,
    /^\.title-login \.micro$/,
    /^\.hub-reg__(word|wordtext|brk)$/,
    /^\.lobby-hub \.hub-tile__en$/,
    /^\.lobby-hub \.tips__head \.micro$/,
    /^\.lobby-hub (\.hub-plate )?\.hub-plate__tag$/,
    /^\.lobby-hub \.hub-entry \.hub-entry__(en|corner|icon)$/,
    /^\.emblem__bracket$/,
  ];
  for (const s of hidden)
    assert.ok(
      allowed.some((re) => re.test(s)),
      `${s} is not a known decoration`,
    );
  // the backdrops are aria-hidden; the captions are literals
  assert.match(read('public/js/screens/lobby.js'), /<div class="hub-bg" aria-hidden="true">/);
  assert.match(read('public/js/screens/lobby.js'), /<div class="hub-radar" aria-hidden="true">/);
  assert.match(read('public/js/screens/title.js'), /class=\$\{`title-bg[^`]*`\}\s+aria-hidden/);
  assert.match(read('public/js/screens/lobby.js'), /<span class="hub-plate__tag">REPORT<\/span>/);
  assert.match(read('public/js/screens/lobby.js'), /<span class="hub-entry__icon" aria-hidden="true">/);
  assert.match(read('public/js/screens/lobby.js'), /<\$\{MicroLabel\}>TACTICAL TIPS<\/\/>/);
  // review of #20: the player's own lobby picture / video and the chosen lobby scene are settings — never hidden
  for (const s of hidden) assert.doesNotMatch(s, /hub-bg__own|hub-scene|\.hub-bg > \*|\.title-bg > \*/, s);
  // a season's tokens go back to the theme's (not to a new colour)
  const season = rule(/\.lobby-hub\.lobby-hub\[data-season\]$/);
  for (const k of ['--accent-400', '--accent-500', '--accent-600', '--accent-glow'])
    assert.equal(season[k], 'inherit', k);
});

const THEMES = { astral: { ...ROOTV }, classic: { ...ROOTV, ...CLASSIC_TOKENS } };
const rgbOf = (v) => (colourChannels(v) || '0 0 0').split(' ').map(Number);
function colour(value, theme) {
  const v = value.trim();
  let m = /^var\((--[\w-]+)\)$/.exec(v);
  if (m) return colour(theme[m[1]], theme);
  m = /^color-mix\(in srgb, (.+?) ([\d.]+)%, (.+)\)$/.exec(v);
  if (m) {
    const a = colour(m[1], theme);
    const b = colour(m[3], theme);
    const p = Number(m[2]) / 100;
    return [0, 1, 2].map((i) => a[i] * p + b[i] * (1 - p));
  }
  return rgbOf(v);
}
const lum = ([r, g, b]) =>
  [r, g, b]
    .map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    })
    .reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('titles and mode cards keep their ink on the sky and on their faces (Astral, Classic)', () => {
  const failures = [];
  // (the mixed sky: the last declaration, in the @supports block)
  const sky = strip(read('public/css/screens/lobby-astral.css')).match(/--astral-sky:([^;]*color-mix[^;]*);/)[1];
  const bloom = /radial-gradient\(60% 55% at 50% 42%, (color-mix\([^()]*(?:\([^()]*\)[^()]*)*\))/.exec(sky)[1];
  for (const [name, th] of Object.entries(THEMES)) {
    const check = (label, ink, face, need) => {
      const r = ratio(colour(ink, th), colour(face, th));
      if (r < need) failures.push(`${name} · ${label}: ${r.toFixed(2)}:1`);
    };
    check('lobby title on the bloom', rule(/\.hub-center__title$/).color, bloom, 4.5);
    check('version line on the bloom', rule(/\.hub-center__en$/).color, bloom, 4.5);
    check('title tag line on the bloom', rule(/\.title-tag$/).color, bloom, 4.5);
    const coop = rule(/\.hub-entry\.hub-entry--coop$/);
    check('同盟模拟 on its light face', coop.color, 'var(--paper-2)', 4.5);
    check(
      "a blue plate's label",
      rule(/\.hub-plate \.hub-plate__label$/).color,
      'color-mix(in srgb, var(--accent-700) 45%, var(--accent-800))',
      4.5,
    );
    check(
      '独立模拟 on its violet face',
      rule(/\.hub-entry\.hub-entry$/).color,
      'color-mix(in srgb, var(--accent-800) 72%, var(--tier-4))',
      4.5,
    );
    check('开始 on the Start slab', 'var(--text-on-paper)', 'var(--paper-2)', 4.5);
  }
  assert.deepEqual(failures, []);
});

test('the sky has a real fallback: the plain sky by default, the mixed one only where color-mix() is supported', () => {
  const css = strip(read('public/css/screens/lobby-astral.css'));
  const sup = css.indexOf('@supports (color: color-mix(in srgb, red 50%, blue))');
  assert.ok(sup > 0, 'an @supports block');
  const before = css.slice(0, sup);
  const plain = /--astral-sky:([^;]*);/.exec(before);
  assert.ok(plain, 'a default sky outside it');
  assert.doesNotMatch(
    plain[1],
    /color-mix/,
    'the default holds no color-mix() (a custom property cannot fall back after substitution)',
  );
});

test('every color-mix() in the layer is gated on @supports (a var() declaration cannot fall back to an earlier one)', () => {
  // a declaration holding var() is kept at parse time and turns invalid at computed-value time where color-mix() is not
  // understood: the property then takes its initial value (a transparent plate), not the preceding declaration
  const css = strip(read('public/css/screens/lobby-astral.css'));
  const gate = '@supports (color: color-mix(in srgb, red 50%, blue))';
  const open = [];
  const bad = [];
  let i = 0;
  while (i < css.length) {
    if (css.startsWith(gate, i)) {
      open.push('gate');
      i = css.indexOf('{', i) + 1;
      continue;
    }
    const ch = css[i];
    if (ch === '{')
      open.push(
        css
          .slice(css.lastIndexOf('}', i) + 1, i)
          .trim()
          .startsWith('@supports')
          ? 'other'
          : 'rule',
      );
    else if (ch === '}') open.pop();
    else if (css.startsWith('color-mix(', i) && !open.includes('gate'))
      bad.push(css.slice(Math.max(0, i - 60), i + 30).replace(/\s+/g, ' '));
    i++;
  }
  assert.deepEqual(bad, [], 'a color-mix() outside the @supports gate');
});

test("an installed season's extracted title art stands in for the text title only under an official-art theme", () => {
  const title = read('public/js/screens/title.js');
  assert.match(title, /const official = useOfficialLook\(\);\s*const regStill =\s*official && regStart &&/);
  assert.match(read('public/js/screens/lobby.js'), /\$\{\s*official && chinese && lockup\s*\?/);
});
