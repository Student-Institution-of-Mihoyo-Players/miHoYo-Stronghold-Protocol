// The Astral room and settlement layers (docs/UI-STYLE.md §4): the waiting room (public/css/screens/room-astral.css)
// and the settlement flow / full report (public/css/screens/settle-astral.css), plus official-sprite gating in
// public/js/screens/settle.js and public/js/screens/result.js. Each layer loads in page order, steps aside for an
// official-art theme, hides only decoration and official button sprites, keeps every color-mix() behind @supports, keeps
// the states the base sheets tell apart (variantCollisions), and keeps its inks readable in both Astral and Classic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  read,
  strip,
  rulesOf,
  G,
  THEMES,
  contrast,
  variantCollisions,
  ungatedColorMix,
} from '../helpers/astralLayer.js';

const RM = 'public/css/screens/room-astral.css';
const ST = 'public/css/screens/settle-astral.css';
const RM_RULES = rulesOf(RM);
const ST_RULES = rulesOf(ST);

const rule = (rules, sel) => {
  const r = rules.find((x) => x.sel === G + sel);
  assert.ok(r, `rule ${sel}`);
  return r.decls;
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
  }
});

test('only decoration and official button sprites are hidden', () => {
  const allowed = [
    /^\.rs-brief \.micro$/,
    /^\.rs-go\.proto-start \.proto-start__mark > \*$/,
    /^\.settle__btnbg$/,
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

test('key inks remain readable in both Astral and Classic themes', () => {
  const checks = [
    ['var(--text-hi)', 'var(--bg-0)', 4.5, 'high text on bg-0'],
    ['var(--text-md)', 'var(--bg-0)', 4.5, 'medium text on bg-0'],
    ['var(--text-on-paper)', 'var(--paper)', 4.5, 'paper button ink'],
    ['var(--text-on-accent)', 'var(--accent-400)', 4.5, 'accent strip/button ink'],
    ['var(--gold)', 'var(--bg-0)', 4.5, 'gold outcome/title on bg-0'],
    ['var(--red-premium)', 'var(--bg-0)', 4.5, 'crimson outcome/title on bg-0'],
    ['var(--text-on-paper)', 'var(--tier-5)', 4.5, 'tier-5 chip ink'],
    ['var(--text-on-paper)', 'var(--tier-6)', 4.5, 'tier-6 chip ink'],
  ];
  for (const [name, th] of Object.entries(THEMES)) {
    for (const [ink, face, min, label] of checks) {
      const r = contrast(ink, face, th);
      assert.ok(r >= min, `${name} ${label}: ${r.toFixed(2)}:1 < ${min}:1`);
    }
  }
  assert.equal(rule(RM_RULES, '.rs-go.proto-start').color, 'var(--text-on-paper)');
  assert.equal(rule(RM_RULES, '.rs-go.proto-start.is-ready').color, 'var(--text-on-accent)');
  assert.equal(rule(ST_RULES, '.sself__title').color, 'var(--gold)');
  assert.equal(rule(ST_RULES, '.sself.is-lose .sself__title').color, 'var(--red-premium)');
});

test('settle.js and result.js gate Arknights settle/* and season logo sprites behind useOfficialLook()', () => {
  const settleSrc = read('public/js/screens/settle.js');
  const resultSrc = read('public/js/screens/result.js');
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
});
