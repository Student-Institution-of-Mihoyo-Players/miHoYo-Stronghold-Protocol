// The built-in HUD layout (Currency Wars' places; css/screens/game-astral.css "the HUD layout"): the round timeline's
// nodes (ui/roundTimeline.js roundNodes), Ready's and the effects' measured slots (sideSlots), the camera's top band
// and side paddings in that layout (ui/fieldHost.js hudBands / hudPadding), and the panel docks (ui/gameLogic/panel.js).
// The rendered checks (every own pad tappable, no HUD block over another, desktop to phone): hud-layout.browser.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const CONFIG = JSON.parse(read('data/config.json'));
const { roundNodes, sideSlots } = await import('../../public/js/ui/roundTimeline.js');
const { hudBands, hudPadding, HUD_SIDE, HUD_REM } = await import('../../public/js/ui/fieldHost.js');
const { panelSlots, bondPopupPlace, PANEL_RIGHT_GAP, HUD_SIDE_PANEL } =
  await import('../../public/js/ui/gameLogic/panel.js');

test('roundNodes: one node per round of the mode, its kind from the mode data, the current one lit', () => {
  const mode = CONFIG.modes.mode_single_normal; // spRounds [6, 9], bossRound 14, hiddenRound 15, lastRound 14
  const pub = { round: 6, bossRound: 14, hiddenRound: 15, lastRound: 14 };
  const nodes = roundNodes(mode, pub);
  assert.equal(nodes.length, 14, 'the Hidden Core is a secret until it is reached (the top bar shows ??)');
  assert.deepEqual(
    nodes.filter((n) => n.kind === 'sp').map((n) => n.round),
    [6, 9],
  );
  assert.deepEqual(
    nodes.filter((n) => n.kind === 'boss').map((n) => n.round),
    [14],
  );
  assert.deepEqual(nodes.map((n) => n.state).slice(4, 8), ['past', 'now', 'next', 'next']);
  assert.equal(nodes.filter((n) => n.state === 'now').length, 1);
  const shown = roundNodes(mode, { ...pub, round: 15 }, { hiddenShown: true });
  assert.equal(shown.length, 15);
  assert.equal(shown[14].kind, 'hidden');
  assert.equal(shown[14].state, 'now');
  // every mode of the data: a node per round up to its last, the boss node at its bossRound
  for (const [id, m] of Object.entries(CONFIG.modes)) {
    const n = roundNodes(m, { round: 1, bossRound: m.bossRound, hiddenRound: m.hiddenRound, lastRound: m.lastRound });
    assert.equal(n.length, m.lastRound, id);
    assert.equal(n.find((x) => x.kind === 'boss')?.round, m.bossRound, id);
  }
  // no data (a test room, a plugin mode without rounds): no track, nothing invented
  assert.deepEqual(roundNodes(null, {}), []);
});

const R = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });

test("sideSlots: Ready above the shop's tools, left of the squad when it reaches down; effects above the corner, the alliances above them", () => {
  const hud = R(0, 0, 1600, 900);
  const rem = 83.33;
  // desktop: the squad ends far above Ready
  const d = sideSlots({
    hud,
    tools: R(1250, 567, 1593, 682),
    team: R(1424, 98, 1583, 385),
    corner: R(20, 833, 311, 880),
    ready: R(1383, 0, 1575, 71),
    effects: R(20, 0, 195, 90),
    card: R(1403, 682, 1593, 893),
    rem,
  });
  assert.ok(Math.abs(d.readyBottom - (900 - 567 + 8.333)) < 0.01, 'just above the tools');
  assert.equal(d.readyRight, 1600 - 1593, "the tools' right edge");
  assert.equal(
    d.readyWidth,
    Math.max(190, 2.4 * rem),
    'as wide as the store card (at least 2.4rem), not the whole tools row',
  );
  assert.ok(d.readyWidth < 1593 - 1250, 'narrower than the tools row');
  assert.ok(
    Math.abs(d.effectsBottom - Math.max(rem, 900 - 833 + 8.333)) < 0.01,
    'just above the corner, at least 1rem up',
  );
  const tall = sideSlots({ hud, tools: null, team: null, corner: R(20, 780, 311, 880), ready: null, rem });
  assert.ok(Math.abs(tall.effectsBottom - (900 - 780 + 8.333)) < 0.01, 'a taller corner (two rows) pushes it up');
  assert.ok(Math.abs(d.bondsBottom - (d.effectsBottom + 90 + 8.333)) < 0.01, 'the column stops above the effects row');
  // a short phone: the squad reaches below Ready's top → Ready goes left of the squad column
  const p = sideSlots({
    hud: R(0, 0, 756, 366),
    tools: R(609, 206, 746, 253),
    team: R(672, 47, 748, 185),
    corner: R(10, 284, 120, 356),
    ready: R(652, 0, 744, 34),
    rem: 40,
  });
  assert.ok(p.readyRight > 756 - 672, 'clear of the squad');
  // a full-width shop row (the regulation shop on a phone, 844×390: its row from x 3, top 323) lies under the effects: the
  // effects row goes above it, and the alliances column above them (it was drawn under the row's empty left end)
  const phone = sideSlots({
    hud: R(0, 0, 844, 390),
    tools: R(615, 258, 841, 317),
    team: null,
    corner: R(10, 346, 184, 380),
    ready: null,
    effects: R(10, 0, 66, 43),
    shop: R(3, 323, 841, 387),
    rem: 40,
  });
  assert.equal(phone.effectsBottom, 390 - 323 + 6, 'above the shop row');
  assert.equal(phone.bondsBottom, phone.effectsBottom + 43 + 6);
  // a shop row that starts right of the left lane (Covenant, or the desktop regulation row from x 320) changes nothing
  const lane = sideSlots({
    hud: R(0, 0, 844, 390),
    tools: null,
    team: null,
    corner: R(10, 346, 184, 380),
    ready: null,
    shop: R(326, 281, 834, 382),
    rem: 40,
  });
  assert.equal(lane.effectsBottom, Math.max(40, 390 - 346 + 6));
  // no shop on screen (scouting a teammate's board in prep — Ready stays): Ready at the bottom edge, its CSS width; no corner
  // → no effects or column slot
  const edge = 0.3 * rem;
  assert.deepEqual(sideSlots({ hud, tools: null, team: null, corner: null, ready: null, rem }), {
    readyBottom: edge,
    readyRight: edge,
    readyWidth: null,
    effectsBottom: null,
    bondsBottom: null,
  });
  // …and the squad check still runs there: a squad column reaching down to Ready moves it left of the column (review of #17)
  const scout = sideSlots({
    hud: R(0, 0, 756, 366),
    tools: null,
    team: R(672, 47, 748, 330),
    corner: null,
    ready: R(0, 0, 96, 40),
    rem: 40,
  });
  assert.equal(scout.readyBottom, 12);
  assert.ok(scout.readyRight >= 756 - 672, `left of the squad (${scout.readyRight})`);
  const clear = sideSlots({
    hud: R(0, 0, 1600, 900),
    tools: null,
    team: R(1424, 98, 1583, 385),
    corner: null,
    ready: R(0, 0, 200, 71),
    rem,
  });
  assert.equal(clear.readyRight, edge, 'a short squad column leaves Ready at the right edge');
  assert.deepEqual(sideSlots({ hud: null, rem }), {
    readyBottom: null,
    readyRight: null,
    readyWidth: null,
    effectsBottom: null,
    bondsBottom: null,
  });
});

/** Run `fn` with a stubbed DOM: the root font size, the HUD layer's layout flag, the timeline strip's and bond strip's boxes. */
function withDom({ rem, side, stripBottom = 0, bondsBottom = 0 }, fn) {
  const g = globalThis;
  const saved = { document: g.document, getComputedStyle: g.getComputedStyle };
  const hud = { getBoundingClientRect: () => ({ top: 0, bottom: 0 }) };
  g.getComputedStyle = (el) => ({
    fontSize: `${rem}px`,
    getPropertyValue: (p) => (el === hud && p === '--hud-layout' ? (side ? ' side' : '') : ''),
  });
  g.document = {
    documentElement: {},
    querySelector: (s) =>
      s === '.gm__hud'
        ? hud
        : s === '.gtop__center'
          ? { getBoundingClientRect: () => ({ bottom: stripBottom, height: stripBottom ? 50 : 0 }) }
          : s === '.gm__bonds'
            ? { getBoundingClientRect: () => ({ bottom: bondsBottom, height: bondsBottom ? 80 : 0 }) }
            : null,
    querySelectorAll: () => [],
  };
  try {
    return fn();
  } finally {
    g.document = saved.document;
    g.getComputedStyle = saved.getComputedStyle;
  }
}

test("hudBands: in the built-in layout the top band is the timeline strip's, not the old bond strip's; the bottom band is unchanged", () => {
  const size = { width: 1920, height: 1080 };
  const legacy = withDom({ rem: 100, side: false, bondsBottom: 210 }, () => hudBands('prep', size));
  const side = withDom({ rem: 100, side: true, stripBottom: 88, bondsBottom: 900 }, () => hudBands('prep', size));
  assert.equal(
    legacy.top,
    Math.max(210, 100 * HUD_REM.bondStripBottom, 100 * HUD_REM.bondStripTop + HUD_REM.bondArrowPx),
    'the old strip band (as before)',
  );
  assert.equal(
    side.top,
    90,
    'the strip (88) or the floor HUD_SIDE.top (.9rem), whichever is lower down; the alliances column is ignored',
  );
  assert.ok(side.top < legacy.top, "the board has the old strip's band back");
  assert.equal(side.bottom, legacy.bottom, 'the shop bar band is the same');
  assert.equal(withDom({ rem: 100, side: true, stripBottom: 120 }, () => hudBands('prep', size)).top, 120);
  assert.equal(
    withDom({ rem: 100, side: true }, () => hudBands('normal', size)),
    null,
    'still prep cameras only',
  );
});

test('hudPadding: in the built-in layout the side paddings clear both columns (compact alliances on a short screen)', () => {
  const p = withDom({ rem: 100, side: true }, () => hudPadding('prep', { width: 1920, height: 1080 }));
  assert.equal(p.left, 100 * HUD_SIDE.leftPad);
  assert.equal(p.right, 100 * HUD_SIDE.rightPad);
  const phone = withDom({ rem: 40, side: true }, () => hudPadding('prep', { width: 844, height: 390 }));
  assert.equal(phone.left, Math.max(40 * HUD_SIDE.compactWidth, HUD_SIDE.compactWidthPx) + 40 * HUD_SIDE.edge);
  // the old layout: unchanged
  assert.deepEqual(
    withDom({ rem: 100, side: false }, () => hudPadding('prep', { width: 1920, height: 1080 })),
    { top: 195, bottom: 320, left: 225, right: 90 },
  );
});

test('HUD_SIDE mirrors the layout CSS', () => {
  const css = read('public/css/screens/game-astral.css');
  assert.match(
    css,
    /\.gm \.gm__bonds \{\s*left: 0?\.2rem;\s*right: auto;\s*top: 1\.18rem;\s*bottom: var\(--bonds-bottom, 2\.9rem\);\s*width: 2\.1rem;/,
  );
  assert.ok(Math.abs(HUD_SIDE.leftPad - (0.2 + 2.1)) < 1e-9);
  assert.match(
    css,
    /@media \(max-height: 520px\) \{\s*html:not\(\[data-sp-official\]\) \.gm \.gm__bonds \{\s*width: max\(1\.1rem, calc\(56px \* var\(--sp-ui, 1\)\), 32px\);\s*\}/,
  );
  assert.equal(HUD_SIDE.compactMaxH, 520);
  assert.match(css, /\.gm__hud \{\s*--hud-layout: side;\s*\}/);
});

test('panelSlots / bondPopupPlace: the right dock clears the squad column only in the built-in layout', () => {
  const vp = { width: 1920, height: 1080 };
  const old = panelSlots(vp, 100);
  const side = panelSlots(vp, 100, { side: true });
  assert.equal(old.right.right, 1920 - 100 * PANEL_RIGHT_GAP, 'unchanged without the flag');
  assert.equal(side.right.right, 1920 - 100 * HUD_SIDE_PANEL.right);
  assert.deepEqual(side.left, old.left, 'the left slot is the same');
  // a unit's underframe under the old right popup but clear of the new one moves the choice accordingly
  const uf = { left: 1500, right: 1550, top: 400, bottom: 450 };
  assert.equal(bondPopupPlace(uf, vp, 100, null), 'left');
  assert.equal(bondPopupPlace(null, vp, 100, null, { side: true }), 'left');
  assert.equal(
    bondPopupPlace({ left: 300, right: 700, top: 400, bottom: 450 }, vp, 100, null, { side: true }),
    'right',
  );
});

test("an alliance's badge metal follows its reached tier (bronze, silver, gold); none = slate", () => {
  const src = read('public/js/ui/bondStrip.js');
  assert.match(
    src,
    /data-metal=\$\{!b\.active \|\| !tier \? null : tier >= Math\.max\(1, th\.length\) \? 'gold' : tier >= 2 \? 'silver' : 'bronze'\}/,
  );
  const css = read('public/css/screens/game-astral.css');
  for (const m of ['bronze', 'silver', 'gold'])
    assert.match(css, new RegExp(`\\.bslot\\[data-metal=['"]${m}['"]\\] \\.bond__core \\{`), m);
});
