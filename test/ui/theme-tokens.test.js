// The colour roles of the interface (docs/UI-STYLE.md): every screen paints through them, the Classic preset fills
// every one, and no stylesheet repeats a role's colour as a literal (it would not follow a preset, a pack or a plugin).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHANNEL_TOKENS, LEGACY_TOKEN_NAMES, THEME_TOKENS, colourChannels } from '../../shared/plugins/theme.js';
import { CLASSIC_ID, CLASSIC_PACK, CLASSIC_TOKENS, withPresetBase } from '../../shared/uiThemePresets.js';
import { themeDeclarations } from '../../shared/uiTheme.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const CSS_DIRS = ['public/css', 'public/css/screens', 'public/studio'];
const sheets = CSS_DIRS.flatMap((d) =>
  readdirSync(join(ROOT, d))
    .filter((f) => f.endsWith('.css'))
    .map((f) => join(d, f)),
);
const themeCss = readFileSync(join(ROOT, 'public/css/theme.css'), 'utf8');
/** @type {Record<string, string>} */
const root = {};
for (const block of themeCss.matchAll(/:root\s*\{([^}]+)\}/g)) {
  for (const [, name, value] of block[1].replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
    root[name] = value.trim();
}
/** The colour roles: settable, current names, a literal value on :root (not a wash, not --bk-c). */
const roles = Object.keys(THEME_TOKENS).filter(
  (n) => THEME_TOKENS[n] === 'colour' && !Object.hasOwn(LEGACY_TOKEN_NAMES, n) && colourChannels(root[n] ?? '') != null,
);

test('the Classic preset paints exactly the colour roles of the built-in look', () => {
  assert.ok(roles.length > 40);
  assert.deepEqual(Object.keys(CLASSIC_TOKENS).sort(), roles.sort());
  for (const [name, value] of Object.entries(CLASSIC_TOKENS))
    assert.ok(colourChannels(value), `${name} is a colour literal`);
});

test('every see-through role has a twin on :root, in the preset too', () => {
  for (const name of CHANNEL_TOKENS) {
    assert.ok(roles.includes(name), `${name} is a role`);
    assert.equal(root[`${name}-rgb`], colourChannels(root[name]));
  }
  const decl = themeDeclarations(CLASSIC_PACK);
  assert.equal(decl.id, CLASSIC_ID);
  assert.equal(decl.props['--accent-500'], '#4ed8af');
  assert.equal(decl.props['--accent-500-rgb'], '78 216 175');
  assert.equal(decl.props['--bg-0-rgb'], '12 15 14');
});

test('every twin a stylesheet reads is defined, and no stylesheet repeats a surface, accent or text colour as a literal', () => {
  const values = new Map();
  // the identity families; a status or tier hue may also be a plain warning or medal colour
  for (const name of roles.filter((n) => /^--(bg|line|paper|accent|text|info)/.test(n))) {
    for (const v of [root[name], CLASSIC_TOKENS[name]]) {
      const ch = colourChannels(v);
      if (ch && ch !== '255 255 255' && ch !== '0 0 0') values.set(ch, name);
    }
  }
  for (const file of sheets) {
    const text = readFileSync(join(ROOT, file), 'utf8')
      .replace(/:root\s*\{[^}]*\}/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, twin] of text.matchAll(/var\((--[\w-]+-rgb)\)/g))
      assert.ok(root[twin], `${file}: ${twin} is defined`);
    for (const m of text.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)v]*\)/g)) {
      const ch = colourChannels(m[0]);
      assert.equal(
        ch && values.has(ch) ? `${m[0]} is ${values.get(ch)}` : '',
        '',
        `${file}: use var(${values.get(ch)})`,
      );
    }
  }
});

test('an official-art pack paints over the Classic palette; other packs and the built-in look do not', () => {
  const official = withPresetBase({ id: 'x', official: true, tokens: { '--gold': '#123456' } });
  assert.equal(official.tokens['--accent-500'], '#4ed8af');
  assert.equal(official.tokens['--gold'], '#123456', "the pack's own token wins");
  const imported = { id: 'y', tokens: { '--gold': '#123456' } };
  assert.equal(withPresetBase(imported), imported);
  assert.equal(withPresetBase(null), null);
});

/** Every page source under public/ (not vendored code, not local art). */
function pageSources() {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) {
        if (!['public/assets', 'public/vendor', 'public/i18n'].includes(rel)) walk(rel);
        continue;
      }
      if (/\.(css|html|js|mjs)$/.test(e.name)) out.push(rel);
    }
  };
  walk('public');
  return out;
}

test('no page source reads a 0.4 token name or an undefined twin, inline styles and dev pages included', () => {
  const files = pageSources();
  assert.ok(files.some((f) => f.startsWith('public/dev/')) && files.some((f) => f.endsWith('.html')));
  for (const file of files) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    for (const [, name] of text.matchAll(/var\(\s*(--[\w-]+)/g)) {
      assert.equal(
        Object.hasOwn(LEGACY_TOKEN_NAMES, name),
        false,
        `${file}: var(${name}) → var(${LEGACY_TOKEN_NAMES[name]})`,
      );
      if (/-rgb$/.test(name)) assert.ok(root[name], `${file}: ${name} is defined on :root`);
    }
  }
});

test('a role name is never a class modifier: the --ice / --mint variants keep the classes the renderers emit', () => {
  const css = sheets.map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n');
  // role tokens are custom properties only; .x--info / .x--accent would be a selector nothing renders
  assert.deepEqual(css.match(/\.[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*(?:__[\w-]+)?--(?:info|accent|paper)\b/g) ?? [], []);
  const shop = readFileSync(join(ROOT, 'public/js/ui/shopBar.js'), 'utf8');
  assert.match(shop, /'toolbtn--ice'/);
  for (const sel of ['.toolbtn--ice', '.shopbar--reg .toolbtn--ice', '.btn--ice'])
    assert.ok(css.includes(sel), `${sel} is styled`);
  assert.match(readFileSync(join(ROOT, 'public/js/ui/matchChrome.js'), 'utf8'), /variant="ice"/);
});

/** A fake <html>: a style map with setProperty / removeProperty and a dataset. */
function fakeRoot() {
  const props = new Map();
  return {
    props,
    dataset: {},
    style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) },
  };
}

test('a cosmetic plugin layers over the selected preset: switching it off shows the preset again, not the built-in look', async () => {
  const { applyThemeTo } = await import('../../shared/uiTheme.js');
  const { applyThemeProperties } = await import('../../public/js/themeVars.js');
  const el = fakeRoot();
  applyThemeTo(el, CLASSIC_PACK);
  let applied = applyThemeProperties(el, [{ name: '--accent-500', value: '#123456' }], new Set());
  assert.equal(el.props.get('--accent-500'), '#123456');
  assert.equal(el.props.get('--accent-500-rgb'), '18 52 86');
  applied = applyThemeProperties(el, [], applied);
  assert.equal(el.props.get('--accent-500'), '#4ed8af', 'the Classic value is back');
  assert.equal(el.props.get('--accent-500-rgb'), '78 216 175');
  // the other order: a plugin set first survives a theme switch, and the theme's own values go with the theme
  applyThemeProperties(el, [{ name: '--mint-500', value: '#abcdef' }], applied);
  applyThemeTo(el, null);
  assert.equal(el.props.get('--accent-500'), '#abcdef');
  assert.equal(el.props.has('--bg-0'), false, 'the built-in look sets nothing of its own');
  applyThemeTo(el, CLASSIC_PACK);
  assert.equal(el.props.get('--accent-500'), '#abcdef', 'a plugin still wins over a preset');
  assert.equal(el.props.get('--bg-0'), '#0c0f0e');
});

test('an official-art pack marks <html> data-sp-official (the Astral HUD layer steps aside); presets, imported packs and the built-in look do not', async () => {
  const { applyThemeTo } = await import('../../shared/uiTheme.js');
  const el = fakeRoot();
  applyThemeTo(el, { id: 'ac_n_initial', official: true, tokens: { '--gold': '#123456' } });
  assert.equal(el.dataset.spOfficial, '');
  applyThemeTo(el, CLASSIC_PACK);
  assert.equal('spOfficial' in el.dataset, false);
  applyThemeTo(el, { id: 'my-pack', tokens: { '--gold': '#123456' } });
  assert.equal('spOfficial' in el.dataset, false);
  applyThemeTo(el, { id: 'imported-official', officialPack: true, tokens: { '--gold': '#654321' } });
  assert.equal(el.dataset.spOfficial, '');
  applyThemeTo(el, null);
  assert.equal('spOfficial' in el.dataset, false);
});

test('presets have their own id namespace: a stored pack named classic is not shadowed, and the setting keeps preset ids', async () => {
  const { sanitizeSettings } = await import('../../public/js/ui/gameLogic/settings.js');
  assert.match(CLASSIC_ID, /^preset:/);
  assert.equal(/^[a-z0-9][a-z0-9_-]{0,39}$/.test(CLASSIC_ID), false, 'no imported pack can take a preset id');
  assert.equal(sanitizeSettings({ uiTheme: CLASSIC_ID }).uiTheme, CLASSIC_ID);
  assert.equal(sanitizeSettings({ uiTheme: 'classic' }).uiTheme, 'classic', 'an imported pack id stays itself');
  assert.equal(sanitizeSettings({ uiTheme: 'preset:nope' }).uiTheme, '');
});

// ---- the roles keep to their kind (review P2 on #9): text roles paint text and drawn marks, surface roles paint surfaces.
// Each declaration is resolved twice: with the built-in values, and with one family swapped for a contrasting but valid
// custom theme. Only the properties of that family may move.
const TEXT_ROLES = [
  '--text-hi',
  '--text-md',
  '--text-lo',
  '--text-dim',
  '--text-on-accent',
  '--text-on-paper',
  '--text-on-action',
  '--text-on-commit',
];
const SURFACE_ROLES = [
  '--bg-0',
  '--bg-1',
  '--bg-2',
  '--bg-3',
  '--bg-4',
  '--bg-glass',
  '--line',
  '--line-2',
  '--line-3',
  '--paper',
  '--paper-2',
  '--rim',
  '--rim-hi',
  '--action',
  '--commit',
  '--commit-hi',
];
const SURFACE_PROPS =
  /^(background(-image|-color)?|box-shadow|--sky-\d|--ridge-[a-z]+|--fog|--btn-bg(-hover)?|--btn-sheen|--hex-bg|--sw-panel|--sw-tile(-2)?)$/;
const TEXT_PROPS = /^(color|-webkit-text-fill-color|--btn-fg|--hex-fg|--sw-ink|--pl-ink)$/;
/** Small drawn marks (dots, plus bars, knobs, pips, a ring's tick) and ink plates on an accent fill: text colour is right there. */
const TEXT_MARKS = [
  /\.readybtn\.is-on \.readybtn__box$/,
  /\.team__spmark\.is-turn i$/,
  /\.rseat__plus::before, \.rseat__plus::after$/,
  /\.status-dot$/,
  /\.lo-op__pot i\.is-on$/,
  /\.lo-op__bond \.lo-bond__dot$/,
  /\.set-toggle i::after$/,
  /\.eqr__aline::before$/,
  /\.lo-mglyph__slash::after$/,
  /\.medal__check$/,
  /\.gtop__frame::before, \.gtop__frame::after$/,
  /^\.gtop__frame/,
  /^\.gtop__plus$/,
];

/** A box-shadow without its rings (0 0 0 <spread> <colour>): a ring is an outline, drawn like a border. */
const withoutRings = (v) =>
  v
    .split(/,(?![^(]*\))/)
    .filter((part) => !/^\s*(inset\s+)?0 0 0 [\d.]+(px|rem)\s/.test(part))
    .join(',');

/** Every declaration of the stylesheets outside :root: { file, sel, prop, value }. */
function declarations() {
  const out = [];
  for (const file of sheets) {
    const text = readFileSync(join(ROOT, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/:root\s*\{[^}]*\}/g, '');
    for (const block of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = block[1].trim().replace(/\s+/g, ' ');
      for (const [, prop, value] of block[2].matchAll(/([\w-]+)\s*:\s*([^;]+)/g))
        out.push({ file, sel, prop: prop.toLowerCase(), value });
    }
  }
  return out;
}

/** A declaration's value with the root roles (and their twins) put in from `vals`. */
function resolve(value, vals) {
  return value
    .replace(/rgb\(var\((--[\w-]+)-rgb\) \/ ([.\d]+)\)/g, (m, n, a) =>
      vals[n] ? `rgb(${colourChannels(vals[n])} / ${a})` : m,
    )
    .replace(/var\((--[\w-]+)\)/g, (m, n) => vals[n] ?? m);
}

function contrasting(names, pick) {
  const base = Object.fromEntries(roles.map((n) => [n, root[n]]));
  const swapped = { ...base };
  for (const n of names) swapped[n] = pick(n);
  return [base, swapped];
}

test('a contrasting text theme (white on a dark accent) moves no surface, gradient, overlay or panel', () => {
  // valid custom values: light ink on accents and papers, dark body text
  const [base, swapped] = contrasting(TEXT_ROLES, (n) => (/on-/.test(n) ? '#ffffff' : '#101010'));
  const moved = declarations().filter(
    (d) =>
      SURFACE_PROPS.test(d.prop) &&
      !TEXT_MARKS.some((re) => re.test(d.sel)) &&
      resolve(d.prop === 'box-shadow' ? withoutRings(d.value) : d.value, base) !==
        resolve(d.prop === 'box-shadow' ? withoutRings(d.value) : d.value, swapped),
  );
  assert.deepEqual(
    moved.map((d) => `${d.file}: ${d.sel} { ${d.prop} }`),
    [],
  );
});

test('a contrasting surface theme (light panels) moves no text colour', () => {
  const [base, swapped] = contrasting(SURFACE_ROLES, () => '#fafafa');
  const moved = declarations().filter(
    (d) => TEXT_PROPS.test(d.prop) && resolve(d.value, base) !== resolve(d.value, swapped),
  );
  assert.deepEqual(
    moved.map((d) => `${d.file}: ${d.sel} { ${d.prop}: ${d.value.trim()} }`),
    [],
  );
});

test('the new roles keep both looks: text-on-paper and paper-2 take the values those places had', () => {
  assert.equal(root['--text-on-paper'], root['--bg-1'], 'Astral: the ink these labels had (bg-1)');
  assert.equal(CLASSIC_TOKENS['--text-on-paper'], CLASSIC_TOKENS['--bg-1']);
  assert.equal(root['--paper-2'], root['--text-md'], 'Astral: the lower stop these faces had (text-md)');
  assert.equal(CLASSIC_TOKENS['--paper-2'], CLASSIC_TOKENS['--text-md']);
});
