// The Astral pre-match layer (public/css/screens/prematch-astral.css, docs/UI-STYLE.md §4): the step header, the briefing
// and the strategy draft in Currency Wars' look. It loads in page order, steps aside for an official-art theme, never
// touches the one pre-match control a pack paints, hides only captions that say nothing, moves no box, and keeps every
// ink readable under Astral, Classic and a light custom theme. (Lessons of #14's review are built in: a hidden label
// must be decoration, and gates and inks are tested, not assumed.)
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
for (const m of strip(read('public/css/screens/prematch-astral.css')).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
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

test('every page with the pre-match screens loads the layer after their sheets and before devices.css and the theme', () => {
  for (const page of ['public/index.html', 'public/dev/game-mock.html']) {
    const html = read(page);
    const at = (p) => html.indexOf(`href="${p}"`);
    const layer = at('/css/screens/prematch-astral.css');
    assert.ok(layer > 0, `${page} loads the layer`);
    for (const sheet of ['/css/screens/briefing.css', '/css/screens/draft.css', '/css/screens/game-astral.css'])
      assert.ok(layer > at(sheet), `${page}: after ${sheet}`);
    assert.ok(layer < at('/css/devices.css') && layer < at('/css/ui-theme.css'), page);
  }
  assert.ok(RULES.length > 20);
});

test('every rule steps aside for an official-art theme, and none touches the control a pack paints (.spov, effect_choose_self_select)', () => {
  assert.deepEqual(
    RULES.filter((r) => !r.sel.startsWith('html:not([data-sp-official])')).map((r) => r.sel),
    [],
  );
  // the pre-match parts css/ui-theme.css paints: none of them may be restyled here
  const painted = [
    ...strip(read('public/css/ui-theme.css')).matchAll(
      /html\[data-sp-slot~=['"](effect_choose_self_select|countdown_effectchoose)['"]\][^{,]*?(\.[\w-]+)/g,
    ),
  ].map((m) => m[2]);
  assert.ok(painted.includes('.spov__inner'), 'reads the painted parts from ui-theme.css');
  for (const { sel } of RULES)
    for (const cls of [...painted, '.countdown']) assert.ok(!sel.includes(cls), `${sel} touches ${cls}`);
});

test('only captions that say nothing are hidden: each one is a fixed English string or aria-hidden', () => {
  const hidden = RULES.filter((r) => r.decls.display === 'none' || r.decls.visibility === 'hidden').map((r) =>
    r.sel.replace('html:not([data-sp-official]) ', ''),
  );
  assert.deepEqual(
    hidden.sort(),
    ['.brief .brief-h .micro', '.brief--reg .reg-htools', '.draft-order__deco', '.stephead__micro'].sort(),
  );
  // hidden with visibility, never display: none — a removed caption would let its neighbours reflow (the bond chip grew
  // into a removed micro line; test/ui/prematch.browser.test.js measures every box with the layer on and off)
  assert.deepEqual(
    RULES.filter((r) => r.decls.display === 'none').map((r) => r.sel),
    [],
  );
  // StepHeader's micro line: a literal at every call site
  const calls = [
    'screens/bandDraft.js',
    'screens/briefing.js',
    'screens/diyCheck.js',
    'ui/regulationBriefing.js',
  ].flatMap((f) => [...read(`public/js/${f}`).matchAll(/<\$\{StepHeader\}[\s\S]*?micro=("[^"]*"|\$\{[^}]*\})/g)]);
  assert.equal(calls.length, 4, 'finds every StepHeader call');
  for (const [, v] of calls) assert.match(v, /^"[A-Z /]+"$/, `StepHeader micro ${v} is a fixed caption`);
  // the briefing heads' micro lines: literals; the counts beside them are their own elements and stay
  for (const f of ['public/js/ui/matchInfo.js', 'public/js/ui/matchEnemies.js']) {
    for (const [, v] of read(f).matchAll(/class="brief-h[^"]*"[^]*?<\$\{MicroLabel\}>([^<]*)<\/\$\{MicroLabel\}>/g))
      assert.match(v, /^(\$\{micro\}|[A-Z /]+)$/, `${f}: ${v}`);
  }
  assert.match(read('public/js/ui/matchInfo.js'), /class="reg-htools" aria-hidden="true"/);
  assert.match(read('public/js/screens/bandDraft.js'), /class="draft-order__deco" aria-hidden="true"/);
  for (const keep of ['.reg-chip', '.brief-banned__n', '.brief-ready', '.draft-order__tip']) {
    assert.ok(!hidden.some((s) => s.includes(keep)), `${keep} stays visible`);
  }
});

test("no box moves or resizes: the layer only repaints (a transform only on a tap target's inner paint)", () => {
  const moved = [];
  // the diamond badge turns the bond's inner disc and glyph; the button (.bond, the tap target) never moves
  const PAINT_ONLY = /\.bond__(core|icon|glyph)$/;
  for (const { sel, decls } of RULES) {
    const subject = sel
      .replace(/:not\((?:[^()]|\([^()]*\))*\)|:hover|:focus-visible/g, '')
      .split(/\s+/)
      .pop();
    for (const p of Object.keys(decls)) {
      if (p === 'transform' && PAINT_ONLY.test(subject)) continue;
      if (
        /^(position|left|right|top|bottom|inset|width|height|min-|max-|margin|padding|transform|flex|grid|gap|font-size|border-width|aspect)/.test(
          p,
        )
      )
        moved.push(`${sel} — ${p}`);
    }
  }
  assert.deepEqual(moved, []);
});

test('Ready: the action face while pressable, the dimmed action face while loading, ready and disabled left alone', () => {
  const sels = RULES.filter((r) => /\.brief-go/.test(r.sel) && r.decls['--btn-bg']);
  const pressable = sels.filter((r) => !/\.is-loading(?!\))/.test(r.sel));
  assert.ok(pressable.length > 0);
  for (const { sel } of pressable)
    for (const state of [':not(.is-active)', ':not(:disabled)', ':not(.is-loading)'])
      assert.ok(sel.includes(state), `${sel} — ${state}`);
  // loading pairs the action face with the action ink (components.css .btn--primary.is-loading: the dimming filter)
  const loading = sels.find((r) => /\.is-loading$/.test(r.sel));
  assert.ok(loading, 'a loading rule');
  assert.equal(loading.decls['--btn-bg'], 'var(--action)');
  assert.equal(loading.decls['--btn-fg'], 'var(--text-on-action)');
  assert.match(
    read('public/css/components.css'),
    /\.btn--primary\.is-loading \{[^}]*filter:/,
    'the shared rule dims it',
  );
  // nothing here restyles the ready (pressed) or disabled faces: briefing.css keeps them
  assert.ok(
    !RULES.some((r) =>
      /\.brief-go[^ ]*(\.is-active|:disabled)(?!\))/.test(r.sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '')),
    ),
    'ready / disabled untouched',
  );
});

// ---- inks ------------------------------------------------------------------------------------------------------------
const THEMES = {
  astral: { ...ROOTV },
  classic: { ...ROOTV, ...CLASSIC_TOKENS },
  light: {
    ...ROOTV,
    '--bg-0': '#eef0fa',
    '--text-hi': '#14162e',
    '--text-md': '#2b2f55',
    '--accent-700': '#c9d6ff',
    '--accent-800': '#dfe6ff',
    '--action': '#14162e',
    '--text-on-action': '#ffffff',
    '--rim': 'rgba(20, 22, 46, .2)',
  },
};
const rgbOf = (v) => (colourChannels(v) || '0 0 0').split(' ').map(Number);
function colour(value, theme) {
  const v = value.trim();
  let m = /^var\((--[\w-]+)\)$/.exec(v);
  if (m) return colour(theme[m[1]], theme);
  m = /^rgb\(var\((--[\w-]+)-rgb\) \/ ([.\d]+)\)$/.exec(v);
  if (m) return [...rgbOf(theme[m[1]]), Number(m[2])];
  m = /^color-mix\(in srgb, (.+?) ([\d.]+)%, (.+)\)$/.exec(v);
  if (m) {
    const a = colour(m[1], theme);
    const b = colour(m[3], theme);
    const p = Number(m[2]) / 100;
    return [0, 1, 2].map((i) => a[i] * p + b[i] * (1 - p)).concat(1);
  }
  const alpha = /rgba?\([^)]*[,/]\s*([.\d]+)\s*\)$/.exec(v);
  return [...rgbOf(v), alpha ? Number(alpha[1]) : 1];
}
const over = (top, under) => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3]));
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
const stops = (bg) =>
  bg.match(
    /color-mix\([^()]*(?:\([^()]*\)[^()]*)*\)|rgb\(var\([^)]*\)[^)]*\)|rgba?\([^)]*\)|var\(--[\w-]+\)|#[0-9a-f]{3,8}\b/gi,
  ) || [];

test('the tabs, chip, Ready and strategy names keep their ink (Astral, Classic, a light custom theme)', () => {
  const failures = [];
  for (const [name, theme] of Object.entries(THEMES)) {
    const page = colour('var(--bg-0)', theme);
    const check = (label, ink, face, need, under = page) => {
      const f = over(colour(face, theme), under);
      const r = ratio(colour(ink, theme), f);
      if (r < need) failures.push(`${name} · ${label}: ${r.toFixed(2)}:1 on ${face}`);
    };
    // a tab's title sits on its first stops (large bold type: 3:1)
    for (const [label, re] of [
      ['briefing tab', /\.brief \.brief-h$/],
      ['draft section tab', /\.draft-grid__sec$/],
    ]) {
      const d = rule(re);
      for (const s of stops(d.background).slice(0, 2)) check(label, d.color, s, 3);
    }
    const chip = rule(/\.reg-chip$/);
    check('bond status chip', chip.color, chip.background, 4.5);
    const go = rule(/\.brief-go\.btn--xl:not\(\.is-active\):not\(:disabled\):not\(\.is-loading\)$/);
    check('Ready', go['--btn-fg'], go['--btn-bg'], 4.5);
    check('Ready (hover)', go['--btn-fg'], go['--btn-bg-hover'], 4.5);
    // the header type stands on the field itself: its brightest stop is the violet bloom
    const field = rule(/\.brief__bg$/).background;
    const bloom = /radial-gradient\(70% 60% at 30% 0%, (color-mix\([^()]*(?:\([^()]*\)[^()]*)*\))/.exec(field);
    assert.ok(bloom, 'the field has its bloom');
    check('step title on the field', 'var(--text-hi)', bloom[1], 4.5);
    check('step count on the field', rule(/\.stephead__of$/).color, bloom[1], 3);
    const exit = rule(/\.stephead__exit \.btn--danger:not\(:disabled\)$/);
    check('exit glyph', exit['--btn-fg'], exit['--btn-bg'], 4.5, colour(bloom[1], theme));
    const nm = rule(/\.dband__name$/);
    check('strategy name', nm.color, stops(nm.background).pop(), 4.5);
  }
  assert.deepEqual(failures, []);
});

test("a strategy card's states keep their own channels (review of #15; test/ui/prematch.browser.test.js renders them)", () => {
  const ring = (re) => RULES.filter((r) => re.test(r.sel) && r.decls['box-shadow']).map((r) => r.sel);
  // hover lights the ring only on a free card that is neither selected nor yours
  for (const sel of ring(/\.dband[^ ]*:hover$/)) {
    if (/\.is-taken/.test(sel.replace(/:not\([^)]*\)/g, ''))) continue;
    for (const not of [':not(.is-taken)', ':not(.is-sel)', ':not(.is-mine)'])
      assert.ok(sel.includes(not), `${sel} — ${not}`);
  }
  // selection and ownership never paint over a taken card's ring; the taken ring holds while hovered too
  for (const sel of ring(/\.dband\.is-(sel|mine)/)) assert.ok(sel.includes(':not(.is-taken)'), sel);
  const taken = ring(/\.dband\.is-taken(:hover)?$/);
  assert.ok(
    taken.some((s) => s.endsWith('.is-taken')) && taken.some((s) => s.endsWith('.is-taken:hover')),
    'the taken ring, hovered or not',
  );
  // keyboard focus is an outline: it never replaces the ring
  const focus = RULES.filter((r) => /\.dband[^ ]*:focus-visible$/.test(r.sel));
  assert.ok(focus.length > 0 && focus.every((r) => r.decls.outline && !r.decls['box-shadow']), 'focus outline');
});
