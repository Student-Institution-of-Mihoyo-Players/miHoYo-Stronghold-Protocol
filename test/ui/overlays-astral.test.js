// The Astral field overlays layer (public/css/screens/overlays-astral.css, docs/UI-STYLE.md §4): choice cards,
// TurnPopup, combat/leader DMG panels, corner tools, emotes, ticker, watching/dead/combat HUD, on-field manipulation
// (underframe, facing wheel, temp overflow, stand-in, equip-replace) and transition plates (RoundPopup, PhasePopup,
// BossPlates, ProtocolBoot, TurnBanner).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  read,
  strip,
  rulesOf,
  THEMES,
  colour,
  contrast,
  variantCollisions,
  ungatedColorMix,
} from '../helpers/astralLayer.js';

const OV = 'public/css/screens/overlays-astral.css';
const RULES = rulesOf(OV);
const GATE_RE = /^html:not\(\[data-sp-official\]\)(?::not\([^)]+\))*\s/;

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

test('index.html and dev/game-mock.html load overlays-astral.css after overlay base sheets & earlier Astral layers, before devices.css & ui-theme.css', () => {
  const index = read('public/index.html');
  const atIndex = (p) => index.indexOf(`href="${p}"`);
  const ovIndex = atIndex('/css/screens/overlays-astral.css');
  assert.ok(ovIndex > 0, 'index.html loads overlays-astral.css');
  for (const s of [
    '/css/screens/game.css',
    '/css/screens/match-popups.css',
    '/css/screens/protocol-boot.css',
    '/css/screens/boss-plates.css',
    '/css/screens/game-panels.css',
    '/css/emotes.css',
    '/css/screens/game-astral.css',
    '/css/screens/prematch-astral.css',
    '/css/screens/lobby-astral.css',
    '/css/screens/menus-astral.css',
    '/css/screens/loadout-astral.css',
    '/css/screens/stats-astral.css',
  ]) {
    assert.ok(atIndex(s) > 0 && ovIndex > atIndex(s), `index.html: overlays-astral.css after ${s}`);
  }
  assert.ok(ovIndex < atIndex('/css/devices.css') && ovIndex < atIndex('/css/ui-theme.css'));

  const mock = read('public/dev/game-mock.html');
  const atMock = (p) => mock.indexOf(`href="${p}"`);
  const ovMock = atMock('/css/screens/overlays-astral.css');
  assert.ok(ovMock > 0, 'game-mock.html loads overlays-astral.css');
  for (const s of [
    '/css/screens/game.css',
    '/css/screens/match-popups.css',
    '/css/screens/protocol-boot.css',
    '/css/screens/boss-plates.css',
    '/css/screens/game-panels.css',
    '/css/emotes.css',
    '/css/screens/game-astral.css',
    '/css/screens/menus-astral.css',
  ]) {
    assert.ok(atMock(s) > 0 && ovMock > atMock(s), `game-mock.html: overlays-astral.css after ${s}`);
  }
  assert.ok(ovMock < atMock('/css/devices.css') && ovMock < atMock('/css/ui-theme.css'));
});

test('every rule steps aside for official-art themes & packs; no @keyframes, !important, :has() or --text-dim', () => {
  assert.ok(RULES.length > 100, `reads ${OV} (${RULES.length})`);
  assert.deepEqual(
    RULES.filter((r) => !GATE_RE.test(r.sel)).map((r) => r.sel),
    [],
    OV,
  );
  const cleaned = strip(read(OV));
  assert.doesNotMatch(cleaned, /@keyframes/, `${OV}: no @keyframes`);
  assert.doesNotMatch(cleaned, /!important/, `${OV}: no !important`);
  assert.doesNotMatch(cleaned, /:has\(/, `${OV}: no :has()`);
  assert.doesNotMatch(cleaned, /--text-dim\b/, `${OV}: no low-contrast --text-dim ink`);
});

test('no element is hidden with display: none (preserves E2E sprite decode and box stability); only allowed chrome uses visibility: hidden', () => {
  assert.deepEqual(
    RULES.filter((r) => r.decls.display === 'none').map((r) => r.sel),
    [],
    'never hide overlays or sprites with display: none',
  );
  const allowedHidden = [
    /\.spov__deco$/,
    /\.sptp__(bg|cube|spark|bar|x)$/,
    /\.combat-metrics__micro$/,
    /\.mpop__(lines|artbg|bot|x|brk|tag|headbg)$/,
    /\.mpop__k::(before|after)$/,
    /\.bpl__map$/,
    /\.core__warn$/,
    /\.pboot__(mtn|terrain|logo|ring|ship)$/,
    /\.tbanner__(topo|ship|logo|ring|head)$/,
  ];
  const visHidden = RULES.filter((r) => r.decls.visibility === 'hidden').map((r) => r.sel);
  assert.ok(visHidden.length >= 20, 'hides expected Arknights sprite/deco elements via visibility: hidden');
  for (const s of visHidden) {
    assert.ok(
      allowedHidden.some((re) => re.test(s)),
      `${OV}: ${s} is not an allowed visibility: hidden selector`,
    );
  }
});

test('every color-mix() is behind @supports', () => {
  assert.deepEqual(ungatedColorMix(OV), [], OV);
});

test('every base variant stays apart under the Astral gate', () => {
  assert.deepEqual(variantCollisions(RULES), [], OV);
});

test('all overlay inks and badges stay readable (>= 4.5:1) in both Astral and Classic themes', () => {
  for (const [name, th] of Object.entries(THEMES)) {
    const checks = [
      ['var(--text-hi)', 'var(--bg-0)', 4.5, 'high text on bg-0'],
      ['var(--text-md)', over('var(--accent-700)', 0.46, 'var(--bg-1)', th), 4.5, 'spcard desc top'],
      ['var(--text-md)', over('var(--bg-2)', 0.85, 'var(--bg-0)', th), 4.5, 'spcard.is-taken desc'],
      ['var(--text-on-paper)', 'var(--paper)', 4.5, 'spcard__confirm / combat active tab'],
      ['var(--text-on-accent)', 'var(--accent-400)', 4.5, 'spcard team tag / pboot check'],
      ['var(--text-on-paper)', 'var(--gold)', 4.5, 'spcard coin / eqr elite'],
      ['var(--accent-300)', over('var(--bg-0)', 0.92, 'var(--accent-800)', th), 4.5, 'spov__desc / spcard__busy'],
      ['var(--text-lo)', 'var(--bg-1)', 4.5, 'combat-metrics inactive tab / spov__tw small'],
      ['var(--text-lo)', 'var(--bg-0)', 4.5, 'end__sub'],
      ['var(--gold)', over('var(--bg-0)', 0.92, 'var(--bg-1)', th), 4.5, 'uframe sell label / fa__title'],
      [
        'var(--red-premium)',
        over('var(--bg-0)', 0.94, 'var(--bg-1)', th),
        4.5,
        'fwheel__cancel / eqr__flag / tempnote',
      ],
      ['var(--amber)', over('var(--bg-0)', 0.92, 'var(--bg-1)', th), 4.5, 'fwheel__tip'],
      ['var(--text-hi)', over('var(--accent-800)', 0.95, 'var(--bg-1)', th), 4.5, 'tbanner__teal text'],
      ['var(--accent-300)', over('var(--bg-0)', 0.88, 'var(--accent-800)', th), 4.5, 'pboot__sub / tbanner__sub'],
    ];
    for (const [ink, face, min, label] of checks) {
      const r = contrast(ink, face, th);
      assert.ok(r >= min, `${name} ${label}: ${r.toFixed(2)}:1 < ${min}:1`);
    }
  }
});
