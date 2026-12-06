// The Astral data screens (docs/UI-STYLE.md §4): 干员调配 (public/css/screens/loadout-astral.css — the list, the detail,
// 干员持有, 自选编队 and the card view) and 统计数据 (public/css/screens/stats-astral.css — the full statistics screen), in
// Currency Wars' data screens on Stronghold Protocol's layout. Each layer loads in page order, steps aside for an
// official-art theme, hides only decoration and official art, keeps every color-mix() behind @supports, keeps the states
// the base sheets tell apart (the cascade check of #27's audit), and keeps its inks readable in the built-in look and in
// Classic; the statistics screen's records are 成就统计's rules (#27), generated and kept equal. The boxes are measured in
// Chrome: test/ui/loadout-astral.browser.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  G,
  read,
  strip,
  rulesOf,
  THEMES,
  colour,
  contrast,
  variantCollisions,
  ungatedColorMix,
  split,
  outranks,
  oklab,
} from '../helpers/astralLayer.js';
import { DIFFICULTY_COLORS } from '../../shared/constants.js';
import { DIFFICULTY_INKS, DIFFICULTY_INK_SHARE, liftToWhite } from '../../public/js/ui/stats.js';

const LO = 'public/css/screens/loadout-astral.css';
const ST = 'public/css/screens/stats-astral.css';
const LO_RULES = rulesOf(LO);
const ST_RULES = rulesOf(ST);
const rule = (rules, sel) => {
  const r = rules.find((x) => x.sel === G + sel);
  assert.ok(r, `rule ${sel}`);
  return r.decls;
};

test('the page loads both layers after the menus layer (its shapes) and the screen sheets, before devices.css and the theme', () => {
  const html = read('public/index.html');
  const at = (p) => html.indexOf(`href="${p}"`);
  for (const layer of ['/css/screens/loadout-astral.css', '/css/screens/stats-astral.css']) {
    assert.ok(at(layer) > 0, layer);
    for (const s of [
      '/css/screens/loadout.css',
      '/css/screens/stats.css',
      '/css/screens/lobby-astral.css',
      '/css/screens/menus-astral.css',
    ])
      assert.ok(at(layer) > at(s), `${layer} after ${s}`);
    assert.ok(
      at(layer) < at('/css/devices.css') && at(layer) < at('/css/ui-theme.css'),
      `${layer} before devices.css and ui-theme.css`,
    );
  }
});

test('every rule steps aside for an official-art theme; no keyframes of their own', () => {
  for (const [file, rules] of [
    [LO, LO_RULES],
    [ST, ST_RULES],
  ]) {
    assert.ok(rules.length > 60, `reads ${file} (${rules.length})`);
    assert.deepEqual(
      rules.filter((r) => !r.sel.startsWith(G)).map((r) => r.sel),
      [],
      file,
    );
    assert.doesNotMatch(strip(read(file)), /@keyframes/, `${file}: a keyframes name is global (#27's audit)`);
  }
});

test("only decoration and official art are hidden: English captions, the old backdrop and seams, the event's sprites and frames", () => {
  const allowed = [
    /^\.(lo|st)-top::after$/,
    /^\.st-top__center > \.micro$/,
    /^\.lo-top__center > \.micro:not\(\.lo-top__heading\)$/,
    /^\.lo-sec__head h3 > \.micro$/,
    /^\.st-card > \.micro$/,
    /^\.lo-quickbtn__txt small$/,
    /^\.lo-tmark__no$/,
    // official sprites (the built-in look draws its own): the selected skill's frame and pointer, the statistics plates
    /^\.lo-sicon \.lo-sicon__outline$/,
    /^\.lo-skill__deco img$/,
    /^\.st \.st-(titlehex__decoration|record-heading__icon|record__decoration|record__icon|bond-frame|strategy-frame|strategy-badge__mark)$/,
  ];
  for (const [file, rules] of [
    [LO, LO_RULES],
    [ST, ST_RULES],
  ]) {
    const hidden = rules
      .filter((r) => r.decls.display === 'none' || r.decls.visibility === 'hidden')
      .map((r) => r.sel.slice(G.length));
    for (const s of hidden)
      assert.ok(
        allowed.some((re) => re.test(s)),
        `${file}: ${s} is not a known decoration`,
      );
  }
  // the captions are literal English (MicroLabel), the backdrops aria-hidden
  assert.match(
    read('public/js/screens/loadout.js'),
    /<\$\{MicroLabel\} tone="mint">\$\{tab === 'ownership' \? 'OPERATOR ROSTER'/,
  );
  assert.match(
    read('public/js/screens/stats.js'),
    /<\$\{MicroLabel\} tone="mint">STATISTICS \/\/ \$\{tabInfo\.micro\}<\/\/>/,
  );
  assert.match(
    read('public/js/screens/loadoutSections.js'),
    /<h3>\$\{t\('技能'\)\}<\$\{MicroLabel\}>SKILL<\/\/><\/h3>/,
  );
});

test("`!important` only in the statistics records, only on the event's inline pictures (as 成就统计's)", () => {
  assert.doesNotMatch(strip(read(LO)), /!important/);
  for (const r of ST_RULES.filter((x) => /!important/.test(x.body))) {
    assert.match(r.sel, /^html:not\(\[data-sp-official\]\) \.st \./, r.sel);
    for (const [, p, v] of r.body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g))
      if (/!important/.test(v)) assert.equal(p.trim(), 'background-image', `${r.sel} { ${p} }`);
  }
});

test("the statistics records are 成就统计's rules (menus-astral.css): every `.achv .x` rule has its `.st .x` twin, equal", () => {
  // (a selector's rules merged in order, as the cascade does: the dialog states some selectors twice)
  const merged = (rules, prefix) => {
    const out = new Map();
    for (const r of rules.filter((x) => x.sel.startsWith(prefix)))
      out.set(r.sel.slice(prefix.length), { ...(out.get(r.sel.slice(prefix.length)) || {}), ...r.decls });
    return out;
  };
  const achv = merged(rulesOf('public/css/screens/menus-astral.css'), `${G}.achv .`);
  const st = merged(ST_RULES, `${G}.st .`);
  assert.ok(achv.size > 40, `reads the dialog's records (${achv.size})`);
  const missing = [];
  for (const [sel, decls] of achv) {
    if (!st.has(sel)) missing.push(sel);
    else assert.deepEqual(st.get(sel), decls, sel);
  }
  assert.deepEqual(missing, [], 'regenerate the records block of stats-astral.css from menus-astral.css');
});

test('every color-mix() is behind @supports', () => {
  for (const file of [LO, ST]) assert.deepEqual(ungatedColorMix(file), [], file);
});

test("the states the base sheets tell apart stay apart (the gate outranks them: #27's audit)", () => {
  assert.deepEqual(variantCollisions(LO_RULES), [], 'loadout-astral.css');
  assert.deepEqual(variantCollisions(ST_RULES), [], 'stats-astral.css');
  // (a generic cell rule outranks a variant stated on the element: #29's audit — the check reads element-final rules too)
  const probe = [...ST_RULES.filter((r) => r.sel !== `${G}.st-table td.st-diff`)];
  assert.ok(
    variantCollisions(probe).some((x) => /\.st-table td\.st-diff \{ color \}/.test(x)),
    'the check sees a variant on an element',
  );
  // the statistics cells the base sheet tells apart: a difficulty in its colour (its lifted ink, --d-ink, where the cell has
  // one), the time and the chevron secondary (the grey the base draws them in)
  assert.equal(rule(ST_RULES, '.st-table td.st-diff').color, 'var(--d-ink, var(--d-color, var(--text-md)))');
  assert.equal(rule(ST_RULES, '.st-table td.st-t').color, 'var(--text-md)');
  assert.equal(rule(ST_RULES, '.st-table td.st-go').color, 'var(--text-md)');
});

test("the name's tier band keeps the white name readable for every tier, built-in look and Classic, along the whole band", () => {
  // the band: the tier's colour darkened on the panel's ink at the leading edge (opaque), fading to a thin tint at 70%, then
  // nothing; composited over the detail panel (bg-0 at .86) over the brightest underlay possible (white). The name is
  // 17 px at the least (not large text): 4.5:1.
  const bg = rule(LO_RULES, '.lo-dhead__name').background;
  const m =
    /^linear-gradient\(90deg, color-mix\(in srgb, var\(--tc, var\(--tier-1\)\) ([\d.]+)%, var\(--bg-0\)\), color-mix\(in srgb, var\(--tc, var\(--tier-1\)\) ([\d.]+)%, transparent\) 70%, transparent\)$/.exec(
      bg,
    );
  assert.ok(m, `the band's shape: ${bg}`);
  const [lead, tint] = [Number(m[1]) / 100, Number(m[2]) / 100];
  assert.match(rule(LO_RULES, '.lo-detail').background, /^rgb\(var\(--bg-0-rgb\) \/ 0?\.86\)$/);
  const rgb = (c) => `rgb(${c.map((x) => Math.round(x)).join(', ')})`;
  const failures = [];
  for (const [name, th] of Object.entries(THEMES)) {
    const ink = 'var(--text-hi)';
    const panel = colour('var(--bg-0)', th).map((c) => c * 0.86 + 255 * 0.14);
    for (let t = 1; t <= 6; t++) {
      const tier = colour(`var(--tier-${t})`, th);
      const a = colour(`color-mix(in srgb, var(--tier-${t}) ${lead * 100}%, var(--bg-0))`, th);
      // premultiplied steps from the opaque edge (alpha 1) to the tint (alpha `tint`) at 70%, then to nothing at 100%
      for (let x = 0; x <= 1.0001; x += 0.05) {
        const f = Math.min(x / 0.7, 1);
        const g = x > 0.7 ? (x - 0.7) / 0.3 : 0;
        const alpha = x <= 0.7 ? 1 - f * (1 - tint) : tint * (1 - g);
        const pre = x <= 0.7 ? a.map((c, i) => c * (1 - f) + tier[i] * tint * f) : tier.map((c) => c * tint * (1 - g));
        const shown = pre.map((c, i) => c + panel[i] * (1 - alpha));
        const r = contrast(ink, rgb(shown), th);
        if (r < 4.5) failures.push(`${name} tier ${t} at ${(x * 100).toFixed(0)}%: ${r.toFixed(2)}:1`);
      }
    }
  }
  assert.deepEqual(failures, []);
});

test('the round portrait clips only its picture: the tier chip in its corner is never cut by the ring', () => {
  const art = rule(LO_RULES, '.lo-card__art');
  assert.equal(art['border-radius'], '50%');
  assert.equal(art.overflow, 'visible', 'the frame lets its corner chip out');
  assert.equal(rule(LO_RULES, '.lo-card__art > img')['border-radius'], '50%', 'the picture is round');
  // the chip lives in the frame; the customized flag is the row's own (not clipped by the frame)
  const src = read('public/js/screens/loadout.js');
  assert.match(
    src,
    /<span class="lo-card__art">\s*<\$\{OperatorImage\}[^\n]*\n\s*<\$\{TierChip\}[^\n]*class="lo-card__tier" \/>\s*<\/span>/,
  );
});

/** The base sheets' tier defaults (`--tc` on an element) that outrank the element's own tier variants (`.x--tN`), each with
 *  whether the layer restates that variant above the default: [{ at, restated }]. */
const tierShadows = (layer) => {
  const base = ['public/css/screens/loadout.css', 'public/css/screens/stats.css']
    .flatMap((f) => rulesOf(f))
    .filter((r) => r.decls['--tc']);
  const out = [];
  base.forEach((V, vi) => {
    const v = /^\.([\w-]+)--t(\d)$/.exec(V.sel);
    if (!v || V.decls['--tc'] !== `var(--tier-${v[2]})`) return;
    const [, k, t] = v;
    base.forEach((D, di) => {
      if (/--t\d/.test(D.sel) || !split(D.sel).cls.includes(`.${k}`)) return;
      // (equal specificity: the later rule wins)
      if (!outranks(D.sel, V.sel) && (outranks(V.sel, D.sel) || di < vi)) return;
      out.push({
        at: `${D.sel} over ${V.sel}`,
        restated: layer.some(
          (L) => L.sel.endsWith(`.${k}--t${t}`) && L.decls['--tc'] === `var(--tier-${t})` && outranks(L.sel, D.sel),
        ),
      });
    });
  });
  return out;
};
test('every row rings in its own tier: a base default that outranks its tier variants (`.lo .lo-card`) is restated above it', () => {
  const found = tierShadows(LO_RULES);
  // (the check is not blind: the list row's default is one — every ring was tier 1's grey, #29's audit)
  assert.deepEqual(
    found.map((x) => x.at),
    [1, 2, 3, 4, 5, 6].map((t) => `.lo .lo-card over .lo-card--t${t}`),
  );
  assert.deepEqual(
    found.filter((x) => !x.restated).map((x) => x.at),
    [],
    'the layer restates each tier above the default',
  );
  // and without the layer's restatement each one is flagged
  const without = LO_RULES.filter((r) => !/\.lo \.lo-card--t\d$/.test(r.sel));
  assert.equal(tierShadows(without).filter((x) => !x.restated).length, 6);
  // the ring is drawn in that tier
  assert.equal(rule(LO_RULES, '.lo-card__art')['border-color'], 'var(--tc)');
  assert.equal(rule(LO_RULES, '.lo-card__art')['box-shadow'], '0 0 0 2px var(--tc)');
});

test("a difficulty's name reads on its row in both looks (4.5:1), with or without color-mix(), the hues in their order, the four no closer than before", () => {
  // where color-mix() is missing (Safari before 16.2), the cell's own --d-ink (the colour lifted toward white in the page,
  // ui/stats.js DIFFICULTY_INKS); behind @supports, lifted toward the theme's --text-hi (the last rule wins)
  const [plain, lifted] = ST_RULES.filter((r) => r.sel === `${G}.st-table td.st-diff`).map((r) => r.decls.color);
  assert.equal(plain, 'var(--d-ink, var(--d-color, var(--text-md)))');
  const m = /^color-mix\(in srgb, var\(--d-color, var\(--text-md\)\) ([\d.]+)%, var\(--text-hi\)\)$/.exec(lifted || '');
  assert.ok(m, `the lifted ink: ${lifted}`);
  // the fallback ink is the same share of the colour, the rest white, for every difficulty, and the table writes it
  assert.equal(DIFFICULTY_INK_SHARE * 100, Number(m[1]), 'one share for both paths');
  assert.deepEqual(Object.keys(DIFFICULTY_INKS), Object.keys(DIFFICULTY_COLORS));
  for (const [d, c] of Object.entries(DIFFICULTY_COLORS)) {
    const want = colour(`color-mix(in srgb, ${c} ${m[1]}%, #ffffff)`, THEMES.astral).map(Math.round);
    assert.deepEqual(colour(DIFFICULTY_INKS[d], THEMES.astral), want, `${d}: ${DIFFICULTY_INKS[d]}`);
  }
  assert.equal(liftToWhite('#000000', 0.6), '#666666');
  assert.equal(liftToWhite('red'), null);
  assert.match(
    read('public/js/screens/stats.js'),
    /<td class="st-diff" style=\$\{DIFFICULTY_COLORS\[d\] \? `--d-color:\$\{DIFFICULTY_COLORS\[d\]\};--d-ink:\$\{DIFFICULTY_INKS\[d\]\}`/,
  );
  assert.match(
    strip(read(ST)),
    /@supports \(color: color-mix\(in srgb, red 50%, blue\)\) \{\s*html:not\(\[data-sp-official\]\) \.st-table td\.st-diff \{[^}]*color: color-mix/,
  );
  // the row's face: the dark slab (bg-0 at .5; hovered bg-1 at .75) over the sky — never lighter than --bg-3 (measured in
  // Chrome: test/ui/loadout-astral.browser.test.js), so the bound here is --bg-3 itself, opaque. The name is 14 px bold.
  assert.match(rule(ST_RULES, '.st-table td').background, /^rgb\(var\(--bg-0-rgb\) \/ 0?\.5\)$/);
  assert.match(rule(ST_RULES, '.st-table tbody tr:hover td').background, /^rgb\(var\(--bg-1-rgb\) \/ 0?\.75\)$/);
  const hue = (c) => {
    const [, a, b] = oklab(c);
    return (Math.atan2(b, a) * 180) / Math.PI;
  };
  const apart = (cs) => {
    let min = Infinity;
    for (let i = 0; i < cs.length; i++)
      for (let j = i + 1; j < cs.length; j++) {
        const [x, y] = [oklab(cs[i]), oklab(cs[j])];
        min = Math.min(min, Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100);
      }
    return min;
  };
  const failures = [];
  for (const [name, th] of Object.entries(THEMES)) {
    const raw = Object.values(DIFFICULTY_COLORS).map((v) => colour(v, th));
    const ink = (v) => `color-mix(in srgb, ${v} ${m[1]}%, var(--text-hi))`;
    const inks = Object.values(DIFFICULTY_COLORS).map((v) => colour(ink(v), th));
    const fallback = Object.values(DIFFICULTY_INKS).map((v) => colour(v, th));
    // (the raw reds are the audit's finding: the check sees them)
    assert.ok(
      Object.values(DIFFICULTY_COLORS).some((v) => contrast(v, 'var(--bg-3)', th) < 4.5),
      `${name}: the raw colours would fail`,
    );
    const names = Object.keys(DIFFICULTY_COLORS);
    for (const [d, v] of Object.entries(DIFFICULTY_COLORS)) {
      const r = contrast(ink(v), 'var(--bg-3)', th);
      if (r < 4.5) failures.push(`${name} ${d}: ${r.toFixed(2)}:1`);
    }
    for (const [d, v] of Object.entries(DIFFICULTY_INKS)) {
      const r = contrast(v, 'var(--bg-3)', th);
      if (r < 4.5) failures.push(`${name} ${d} without color-mix(): ${r.toFixed(2)}:1`);
    }
    // amber → orange → red → crimson, in that order still (each its hue family; the four apart, below)
    const order = (cs) =>
      cs
        .map((c, j) => [hue(c), j])
        .sort((a, b) => b[0] - a[0])
        .map(([, j]) => names[j])
        .join(' > ');
    if (order(inks) !== order(raw)) failures.push(`${name}: hue order ${order(inks)} (was ${order(raw)})`);
    if (apart(inks) < apart(raw))
      failures.push(`${name}: the closest two ΔE ${apart(inks).toFixed(1)} < ${apart(raw).toFixed(1)} before`);
    if (order(fallback) !== order(raw))
      failures.push(`${name} without color-mix(): hue order ${order(fallback)} (was ${order(raw)})`);
    if (apart(fallback) < apart(raw))
      failures.push(
        `${name} without color-mix(): the closest two ΔE ${apart(fallback).toFixed(1)} < ${apart(raw).toFixed(1)} before`,
      );
  }
  assert.deepEqual(failures, []);
});

test('the light faces keep ink on them, the dark slabs white type, the states their colour (built-in look and Classic)', () => {
  const failures = [];
  for (const [name, th] of Object.entries(THEMES)) {
    const check = (label, ink, face, need = 4.5) => {
      const r = contrast(ink, face, th);
      if (r < need) failures.push(`${name} · ${label}: ${r.toFixed(2)}:1`);
    };
    check('the chosen tab', rule(LO_RULES, '.lo-tab.is-on').color, 'var(--paper)');
    check('the chosen statistics tab', rule(ST_RULES, '.st-tab.is-on').color, 'var(--paper)');
    check('a chosen segment', rule(LO_RULES, '.lo-seg button.is-on').color, 'var(--paper)');
    check("the chosen skill's slot", rule(LO_RULES, '.lo-skill.is-on .lo-skill__slot').color, 'var(--paper)');
    check('the chosen tier in the card view', rule(LO_RULES, '.lo-bbar__tier.is-on').color, 'var(--paper)');
    check('已装备', rule(LO_RULES, '.lo-badge--on').color, 'var(--paper)');
    check('a tab on the dark track', rule(LO_RULES, '.lo-tab').color, 'var(--bg-0)');
    check("a chip on the sky's fallback", rule(LO_RULES, '.lo-chip').color, 'var(--accent-800)');
    check('an alliance chip', rule(LO_RULES, '.lo-bond').color, 'var(--bg-0)');
    check('a table cell', rule(ST_RULES, '.st-table td').color, 'var(--bg-0)');
    check('a win', rule(ST_RULES, '.st .t-win').color, 'var(--bg-0)');
    check('the win rate (gold)', rule(ST_RULES, '.st-card--gold .st-card__num').color, 'var(--bg-0)');
    check('a sync warning', rule(LO_RULES, '.lo-sync.is-warn').color, 'var(--bg-0)');
    check('a locked note', rule(LO_RULES, '.lo-note.is-locked').color, 'var(--bg-0)');
    check('未持有', rule(LO_RULES, '.own-card.is-off .own-card__state').color, 'var(--bg-0)');
  }
  assert.deepEqual(failures, []);
});

test("the card view's tier marker: the event's sprite only under an official-art theme, the drawn marker in the built-in look", () => {
  const src = read('public/js/screens/loadout.js');
  assert.match(
    src,
    /function OfficialImg\(\{ src, \.\.\.props \}\) \{\n\s*const official = useOfficialLook\(\);\n\s*return html`<\$\{Img\} src=\$\{official \? src : null\} \.\.\.\$\{props\} \/>`;/,
  );
  assert.match(
    src,
    /<\$\{OfficialImg\} src=\$\{uiUrl\(m, `shopLevelSprite\/shop_level_tag_\$\{tier\}`\)\} class="lo-tmark__art"/,
  );
});

// ---- #29's review of fd2ff2f7: the card view's fallbacks and its title -------------------------------------------------

/** The layer's rules a browser without color-mix() applies: the @supports gate's blocks taken out. */
const withoutColorMix = (file) => {
  let css = strip(read(file));
  const gate = '@supports (color: color-mix(in srgb, red 50%, blue))';
  for (let at = css.indexOf(gate); at >= 0; at = css.indexOf(gate)) {
    let i = css.indexOf('{', at) + 1;
    for (let depth = 1; depth; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
    css = css.slice(0, at) + css.slice(i);
  }
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, head, body]) =>
    head.split(/,(?![^(]*\))/).map((s) => ({
      sel: s.trim().replace(/\s+/g, ' '),
      decls: Object.fromEntries([...body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map(([, p, v]) => [p.trim(), v.trim()])),
    })),
  );
};

test('a portrait that fails to load: its initial on a dark plate of its own, readable in both looks, with or without color-mix()', () => {
  // (review P2: --text-lo over the tier's gradient measured 1.53:1 for Classic's tier 2; without color-mix() the base's pale
  // gradient stayed under the light ink, 1.52:1)
  const glyph = rule(LO_RULES, '.lo-op__glyph');
  assert.match(
    glyph.background || '',
    /^var\(--bg-\d\)$/,
    "an opaque surface role: the card's gradient never shows through the letter",
  );
  assert.match(glyph.color || '', /^var\(--text-(hi|md)\)$/, 'a text role');
  // the card's face where color-mix() is missing: a dark surface role, not the base's pale paper
  const plain = withoutColorMix(LO)
    .filter((r) => r.sel === `${G}.lo-op__pick` && r.decls.background)
    .map((r) => r.decls.background);
  assert.deepEqual(plain, ['var(--bg-2)'], "the card's face without color-mix()");
  const failures = [];
  for (const [name, th] of Object.entries(THEMES)) {
    const r = contrast(glyph.color, glyph.background, th);
    if (r < 4.5) failures.push(`${name}: the initial ${r.toFixed(2)}:1`);
    // (and the old ink over the brightest stop of the old gradient fails: the check is not blind)
    const old = Math.min(
      ...[1, 2, 3, 4, 5, 6].map((t) =>
        contrast('var(--text-lo)', `color-mix(in srgb, var(--tier-${t}) 55%, var(--bg-1))`, th),
      ),
    );
    if (name === 'classic') assert.ok(old < 3, `classic: the old ink measured ${old.toFixed(2)}:1`);
  }
  assert.deepEqual(failures, []);
});

test("a missing alliance icon: its dot is the light badge's ink (3:1 at least for a drawn mark), in both looks", () => {
  // (review P3: the base's dot on the --paper badge measured 1.44:1)
  const badge = rule(LO_RULES, '.lo-op__bond').background;
  assert.equal(badge, 'var(--paper)');
  const dot = rule(LO_RULES, '.lo-op__bond .lo-bond__dot').background;
  assert.equal(
    dot,
    'var(--text-on-paper)',
    'the ink that belongs on --paper (a drawn mark: theme-tokens.test.js TEXT_MARKS)',
  );
  for (const [name, th] of Object.entries(THEMES)) {
    const r = contrast(dot, badge, th);
    assert.ok(r >= 3, `${name}: the dot ${r.toFixed(2)}:1`);
  }
  // the markup: both the card's badges and the dot it falls back to
  assert.match(
    read('public/js/screens/loadout.js'),
    /<span key=\$\{b\} class="lo-op__bond"[^\n]*\n\s*<\$\{Img\} src=\$\{bondIconUrl\(m, b\)\} fallback=\$\{html`<i class="lo-bond__dot"><\/i>`\} \/>/,
  );
});

test("the header's English caption is hidden only where a title or the tabs stand under it: the card view's own title stays", () => {
  // (review P3: in the card view OPERATOR LOADOUT is the only title; locked, with 快速配置 closed, the header was empty)
  const hidden = LO_RULES.filter((r) => r.decls.visibility === 'hidden' && /\.lo-top__center/.test(r.sel)).map((r) =>
    r.sel.slice(G.length),
  );
  assert.deepEqual(hidden, ['.lo-top__center > .micro:not(.lo-top__heading)']);
  const src = read('public/js/screens/loadout.js');
  // the card view's 干员调配 header: the caption is its heading (a note may follow it, never a title)
  assert.match(
    src,
    /\$\{\s*tab === 'loadout'\s*\?\s*html`<\$\{MicroLabel\} tone="mint" class="lo-top__heading">\$\{quick \? 'QUICK ASSEMBLE' : 'OPERATOR LOADOUT'\}<\/\/>\n\s*\$\{deckNote \? html`<p class="lo-top__note"/,
  );
  // every other caption stands over the tabs or a title (<h2 class="lo-top__title">): those stay decoration
  assert.equal(src.match(/lo-top__heading/g).length, 1, "only the card view's 干员调配 caption is a heading");
  assert.match(
    src,
    /<\$\{MicroLabel\} tone="mint">\$\{tab === 'ownership' \? 'OPERATOR ROSTER' : 'SELF-SELECT SQUAD'\}<\/\/>\n\s*<h2 class="lo-top__title">/,
  );
  assert.match(
    src,
    /<\$\{MicroLabel\} tone="mint">\$\{tab === 'ownership' \? 'OPERATOR ROSTER' : tab === 'diy' \? 'SELF-SELECT SQUAD' : 'OPERATOR LOADOUT'\}<\/\/>\n\s*<div class="lo-tabs"/,
  );
  // the heading reads as one: the header's white ink, not the caption's accent (the sky's own glow), on the sky's colours
  const ink = rule(LO_RULES, '.lo-top__heading').color;
  assert.equal(ink, 'var(--text-hi)');
  for (const [name, th] of Object.entries(THEMES)) {
    const r = contrast(ink, 'var(--accent-800)', th);
    assert.ok(r >= 4.5, `${name}: the heading ${r.toFixed(2)}:1 on the sky`);
    assert.ok(
      contrast('var(--accent-700)', 'var(--accent-800)', th) < 4.5,
      `${name}: the caption's own ink would not read`,
    );
  }
});

test("below 1200 px a header tab has room for its chosen pill's diamonds: its padding covers them and 1.5 px more", () => {
  // (the base's tighter tabs, .08rem, are narrower than the diamonds' .02rem + .07rem: they touched the label on a phone;
  // measured in Chrome: test/ui/loadout-astral.browser.test.js)
  const rem = (v) => {
    const m = /^(-?[\d.]+)rem$/.exec(v.trim());
    assert.ok(m, `a rem length: ${v}`);
    return Number(m[1]);
  };
  for (const [file, tab] of [
    [LO, '.lo-tab'],
    [ST, '.st-tab'],
  ]) {
    const on = rulesOf(file).find((r) => r.sel === `${G}${tab}.is-on`);
    assert.ok(on, `${file}: ${tab}.is-on`);
    // each diamond: `var(--cw-diamond) left|right <offset> center / <w> <h> no-repeat`
    const marks = [
      ...on.decls.background.matchAll(/var\(--cw-diamond\) (left|right) ([\d.]+rem) center \/ ([\d.]+rem) [\d.]+rem/g),
    ];
    assert.deepEqual(
      marks.map((m) => m[1]),
      ['left', 'right'],
      `${file}: a diamond each side`,
    );
    const reach = Math.max(...marks.map((m) => rem(m[2]) + rem(m[3])));
    const narrow = /@media \(max-width: 1200px\) \{([^{}]*\{[^{}]*\})*[^{}]*\}/g;
    const blocks = [...strip(read(file)).matchAll(narrow)].map((m) => m[0]).filter((b) => b.includes(`${G}${tab} {`));
    assert.equal(blocks.length, 1, `${file}: one narrow rule for ${tab}`);
    for (const side of ['left', 'right']) {
      const m = new RegExp(`padding-${side}: calc\\(([\\d.]+rem) \\+ ([\\d.]+)px\\)`).exec(blocks[0]);
      assert.ok(m, `${file}: ${tab}'s narrow padding-${side}`);
      assert.ok(
        rem(m[1]) >= reach - 1e-9 && Number(m[2]) >= 1.5,
        `${file}: padding-${side} ${m[1]} + ${m[2]}px against the diamonds' ${reach}rem`,
      );
    }
  }
});
