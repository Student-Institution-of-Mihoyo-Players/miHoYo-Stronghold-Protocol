// The Astral room and settlement layers (docs/UI-STYLE.md §4): the waiting room (public/css/screens/room-astral.css)
// and the settlement flow / full report (public/css/screens/settle-astral.css), plus official-sprite gating in
// public/js/screens/settle.js, public/js/screens/result.js and shared MutationObserver in public/js/ui/officialLook.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  read,
  strip,
  rulesOf,
  G,
  THEMES,
  colour,
  contrast,
  variantCollisions,
  ungatedColorMix,
} from '../helpers/astralLayer.js';
import { subscribeOfficialLook } from '../../public/js/ui/officialLook.js';

const RM = 'public/css/screens/room-astral.css';
const ST = 'public/css/screens/settle-astral.css';
const RM_RULES = rulesOf(RM);
const ST_RULES = rulesOf(ST);

const rule = (rules, sel) => {
  const r = rules.find((x) => x.sel === G + sel);
  assert.ok(r, `rule ${sel}`);
  return r.decls;
};

const toHex = (rgb) =>
  `#${rgb
    .map((c) =>
      Math.max(0, Math.min(255, Math.round(c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const over = (fg, alpha, bg, th) => {
  const f = colour(fg, th);
  const b = colour(bg, th);
  return toHex([0, 1, 2].map((i) => f[i] * alpha + b[i] * (1 - alpha)));
};

test('the page loads room-astral.css and settle-astral.css after earlier layers and base sheets, before devices.css and ui-theme.css', () => {
  const html = read('public/index.html');
  const at = (p) => html.indexOf(`href="${p}"`);
  for (const layer of ['/css/screens/room-astral.css', '/css/screens/settle-astral.css']) {
    assert.ok(at(layer) > 0, layer);
    for (const s of [
      '/css/screens/room.css',
      '/css/screens/result.css',
      '/css/screens/settle.css',
      '/css/screens/lobby-astral.css',
      '/css/screens/menus-astral.css',
      '/css/screens/stats-astral.css',
    ]) {
      assert.ok(at(layer) > at(s), `${layer} after ${s}`);
    }
    assert.ok(at(layer) < at('/css/devices.css') && at(layer) < at('/css/ui-theme.css'), `${layer} before devices.css`);
  }
  assert.ok(at('/css/screens/settle-astral.css') > at('/css/screens/room-astral.css'));
});

test('every rule steps aside for an official-art theme; no @keyframes or !important', () => {
  for (const [file, rules] of [
    [RM, RM_RULES],
    [ST, ST_RULES],
  ]) {
    assert.ok(rules.length > 35, `reads ${file} (${rules.length})`);
    assert.deepEqual(
      rules.filter((r) => !r.sel.startsWith(G)).map((r) => r.sel),
      [],
      file,
    );
    const cleaned = strip(read(file));
    assert.doesNotMatch(cleaned, /@keyframes/, `${file}: no @keyframes`);
    assert.doesNotMatch(cleaned, /!important/, `${file}: no !important`);
    assert.doesNotMatch(cleaned, /--text-dim\b/, `${file}: no low-contrast --text-dim ink`);
  }
});

test('only decoration and official button sprites are hidden', () => {
  const allowed = [
    /^\.rs-brief \.micro$/,
    /^\.rs \.rs-go\.proto-start \.proto-start__mark > \*$/,
    /^small\.sintro__foot$/,
    /^\.settle__btnbg$/,
    /^\.result \.brief-h \.micro$/,
    /^\.result__bg::after$/,
    /^\.result__grid$/,
    /^small\.starget__down$/,
  ];
  for (const [file, rules] of [
    [RM, RM_RULES],
    [ST, ST_RULES],
  ]) {
    const hidden = rules
      .filter((r) => r.decls.display === 'none' || r.decls.visibility === 'hidden')
      .map((r) => r.sel.slice(G.length));
    for (const s of hidden) {
      assert.ok(
        allowed.some((re) => re.test(s)),
        `${file}: ${s} is not an allowed hidden decoration`,
      );
    }
  }
});

test('every color-mix() is behind @supports', () => {
  for (const file of [RM, ST]) assert.deepEqual(ungatedColorMix(file), [], file);
});

test('every base variant stays apart under the Astral gate', () => {
  assert.deepEqual(variantCollisions(RM_RULES), [], RM);
  assert.deepEqual(variantCollisions(ST_RULES), [], ST);
});

test('room-astral.css scopes .rs-tools to direct children and keeps disabled Start/Ready above all season/ready rules', () => {
  assert.ok(
    RM_RULES.some((r) => r.sel === `${G}.rs-tools > .btn:not(:disabled):not(.btn--primary)`),
    'uses direct-child selector on .rs-tools buttons',
  );
  assert.deepEqual(
    RM_RULES.filter((r) => r.sel.includes('.rs-tools .btn')).map((r) => r.sel),
    [],
    '.rs-tools never styles nested modal buttons via descendant .btn',
  );
  assert.deepEqual(
    RM_RULES.filter((r) => /\[data-season='act3autochess'\]\s+\.(rs-go|rseat|seat__content)/.test(r.sel)).map(
      (r) => r.sel,
    ),
    [],
    'no act3autochess attribute selector bloat outranking disabled state',
  );
  const idx = (s) => RM_RULES.findIndex((r) => r.sel === G + s);
  const baseIdx = idx('.rs .rs-go.proto-start');
  const readyIdx = idx('.rs .rs-go.proto-start.is-ready');
  const disIdx = idx('.rs .rs-go.proto-start:disabled');
  const readyDisIdx = idx('.rs .rs-go.proto-start.is-ready:disabled');
  assert.ok(baseIdx >= 0 && readyIdx > baseIdx && disIdx > readyIdx && readyDisIdx > readyIdx);
  assert.equal(RM_RULES[disIdx].decls.color, 'var(--text-lo)');
  assert.equal(RM_RULES[readyDisIdx].decls.color, 'var(--text-lo)');

  const baseBgIdx = idx('.rs .rs-go.proto-start::after');
  const readyBgIdx = idx('.rs .rs-go.proto-start.is-ready::after');
  const disBgIdx = idx('.rs .rs-go.proto-start:disabled::after');
  const readyDisBgIdx = idx('.rs .rs-go.proto-start.is-ready:disabled::after');
  assert.ok(baseBgIdx >= 0 && readyBgIdx > baseBgIdx && disBgIdx > readyBgIdx && readyDisBgIdx > readyBgIdx);
  assert.equal(RM_RULES[disBgIdx].decls.background, 'rgb(var(--bg-1-rgb) / 0.9)');
  assert.equal(RM_RULES[readyDisBgIdx].decls.background, 'rgb(var(--bg-1-rgb) / 0.9)');

  const rmRaw = strip(read(RM));
  assert.match(rmRaw, /color-mix\(in srgb, var\(--accent-700\) 45%, var\(--accent-800\)\)/);
  assert.equal(rule(RM_RULES, '.rseat__plate--empty .seat__state.t-dim').color, 'var(--text-md)');
  assert.equal(rule(RM_RULES, '.rs .specbar__label .t-dim').color, 'var(--text-md)');
  assert.equal(rule(ST_RULES, 'small.sintro__foot').visibility, 'hidden');
  assert.equal(rule(ST_RULES, '.result .brief-h .micro').visibility, 'hidden');
});

test('key inks remain readable in both Astral and Classic themes', () => {
  for (const [name, th] of Object.entries(THEMES)) {
    const checks = [
      ['var(--text-hi)', 'var(--bg-0)', 4.5, 'high text on bg-0'],
      ['var(--text-md)', 'var(--bg-0)', 4.5, 'medium text on bg-0'],
      ['var(--text-lo)', 'var(--bg-2)', 4.5, 'sop__glyph (--text-lo on bg-2)'],
      ['var(--text-lo)', 'var(--bg-3)', 4.5, 'tcard__glyph / cardpick__glyph (--text-lo on bg-3)'],
      ['var(--text-md)', over('var(--bg-0)', 0.55, 'var(--accent-800)', th), 4.5, 'sop__noinfo over sky'],
      ['var(--text-md)', over('var(--bg-0)', 0.68, 'var(--accent-800)', th), 4.5, 'rseat__noinfo over sky'],
      ['var(--text-lo)', over('var(--bg-0)', 0.72, 'var(--accent-800)', th), 4.5, 'specbar__who.is-offline'],
      ['var(--text-lo)', over('var(--bg-1)', 0.9, 'var(--accent-800)', th), 4.5, 'disabled Start/Ready slab'],
      ['var(--text-md)', over('var(--bg-0)', 0.86, 'var(--accent-800)', th), 4.5, 'rcard__noinfo on rcard'],
      ['var(--text-on-paper)', 'var(--paper)', 4.5, 'paper button ink'],
      ['var(--text-on-accent)', 'var(--accent-400)', 4.5, 'accent strip/button ink'],
      ['var(--gold)', 'var(--bg-0)', 4.5, 'gold outcome/title on bg-0'],
      ['var(--red-premium)', 'var(--bg-0)', 4.5, 'crimson outcome/title & sintro lose core'],
      ['var(--red-premium)', over('var(--bg-0)', 0.92, 'var(--bg-3)', th), 4.5, 'tcard__cut badge'],
      ['var(--accent-300)', 'var(--bg-1)', 4.5, 'accent-300 on bg-1'],
      ['var(--tier-1)', 'var(--bg-0)', 4.5, 'tier-1 chip ink'],
      ['var(--tier-2)', 'var(--bg-0)', 4.5, 'tier-2 chip ink'],
      ['var(--tier-3)', 'var(--bg-0)', 4.5, 'tier-3 chip ink'],
      ['var(--tier-4)', 'var(--bg-0)', 4.5, 'tier-4 chip ink'],
      ['var(--text-on-paper)', 'var(--tier-5)', 4.5, 'tier-5 chip ink'],
      ['var(--text-on-paper)', 'var(--tier-6)', 4.5, 'tier-6 chip ink'],
      ['var(--text-hi)', over('var(--accent-700)', 0.45, 'var(--accent-800)', th), 4.5, 'rs-loadout top gradient stop'],
      ['var(--text-hi)', 'var(--accent-800)', 4.5, 'rs-loadout bottom gradient stop'],
      [
        'var(--text-md)',
        over('var(--bg-0)', 0.4, over('var(--tier-4)', 0.34, 'var(--accent-800)', th), th),
        4.5,
        'empty seat plate .t-dim over sky bloom',
      ],
      ['var(--text-md)', over('var(--accent-800)', 0.7, 'var(--bg-0)', th), 4.5, 'specbar .t-dim over lower sky'],
      [
        'var(--text-hi)',
        over('var(--tier-4)', 0.34, 'var(--accent-800)', th),
        4.5,
        'ResultView logo .micro over sky bloom',
      ],
      ['var(--text-md)', over('var(--bg-0)', 0.86, 'var(--accent-800)', th), 4.5, 'rcard__round .micro on rcard'],
    ];
    for (const [ink, face, min, label] of checks) {
      const r = contrast(ink, face, th);
      assert.ok(r >= min, `${name} ${label}: ${r.toFixed(2)}:1 < ${min}:1`);
    }
  }
  assert.equal(rule(RM_RULES, '.rs .rs-go.proto-start').color, 'var(--text-on-paper)');
  assert.equal(rule(RM_RULES, '.rs .rs-go.proto-start.is-ready').color, 'var(--text-on-accent)');
  assert.equal(rule(ST_RULES, '.sself__title').color, 'var(--gold)');
  assert.equal(rule(ST_RULES, '.sself.is-lose .sself__title').color, 'var(--red-premium)');
  assert.equal(rule(ST_RULES, '.tcard__cut').color, 'var(--red-premium)');
  assert.equal(rule(ST_RULES, '.sintro.is-lose .sintro__core .sintro__tile').color, 'var(--red-premium)');
});

test('settle.js and result.js gate Arknights settle/* and season logo sprites behind useOfficialLook()', () => {
  const settleSrc = read('public/js/screens/settle.js');
  const resultSrc = read('public/js/screens/result.js');
  const assets = JSON.parse(read('data/assets.json'));
  assert.match(settleSrc, /import \{ useOfficialLook \} from '\.\.\/ui\/officialLook\.js';/);
  assert.match(settleSrc, /function OfficialSprite\(/);
  assert.equal(
    (settleSrc.match(/<\$\{Sprite\}/g) || []).length,
    2,
    'only OfficialSprite and SettleButtonArt use raw <Sprite> directly',
  );
  assert.match(resultSrc, /import \{ useOfficialLook \} from '\.\.\/ui\/officialLook\.js';/);
  assert.match(resultSrc, /const official = useOfficialLook\(\);/);
  assert.match(resultSrc, /const bg = official\s*\?/);
  for (const key of [
    'settle/settlemen_personal_success',
    'settle/settlemen_personal_fail',
    'settle/operator_frame',
    'settle/id_info_bg',
    'settle/settlemen_teamshow_success',
    'settle/settlemen_teamshow_fail',
    'entry/season_logo_settle',
  ]) {
    assert.ok(assets?.ui?.[key], `data/assets.json missing ui['${key}']`);
  }
});

test('subscribeOfficialLook shares one MutationObserver across all subscribers and disconnects on last unsubscribe', () => {
  const origMO = globalThis.MutationObserver;
  const origDoc = globalThis.document;
  let official = false;
  let created = 0;
  let observed = 0;
  let disconnected = 0;
  let trigger = null;

  globalThis.document = {
    documentElement: {
      hasAttribute: (name) => (name === 'data-sp-official' ? official : false),
    },
  };
  globalThis.MutationObserver = class FakeMutationObserver {
    constructor(cb) {
      created++;
      trigger = cb;
    }
    observe() {
      observed++;
    }
    disconnect() {
      disconnected++;
    }
  };

  try {
    const a = [];
    const b = [];
    const c = [];
    const u1 = subscribeOfficialLook((v) => a.push(v));
    const u2 = subscribeOfficialLook((v) => b.push(v));
    const u3 = subscribeOfficialLook((v) => c.push(v));
    assert.equal(created, 1);
    assert.equal(observed, 1);
    assert.equal(disconnected, 0);

    official = true;
    trigger();
    assert.deepEqual(a, [true]);
    assert.deepEqual(b, [true]);
    assert.deepEqual(c, [true]);

    u1();
    u2();
    assert.equal(disconnected, 0);
    official = false;
    trigger();
    assert.deepEqual(a, [true]);
    assert.deepEqual(b, [true]);
    assert.deepEqual(c, [true, false]);

    u3();
    u3();
    assert.equal(disconnected, 1);

    const u4 = subscribeOfficialLook((v) => a.push(v));
    assert.equal(created, 2);
    assert.equal(observed, 2);
    u4();
    assert.equal(disconnected, 2);
  } finally {
    globalThis.MutationObserver = origMO;
    globalThis.document = origDoc;
  }
});
