import { trackCombat } from '../../public/js/battle/metrics.js';
import { HUNTERS, BOUNTY, SPECIAL_BOUNTY, HUNT_REWARDS, isHunterTicket } from '../../shared/stellaronHunters.js';
import { planUnite } from '../../server/match/unite.js';
import { validateClientResult } from '../../server/match/fields.js';
import { createRegistry } from '../../server/match/effectsMeta.js';
import { normalizePersonalChoice, shopBlockReason } from '../../public/js/ui/gameLogic.js';
import { test } from 'node:test';
import { prepareElation, settleElation, startMiracleLog } from '../../server/match/elation.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../server/data.js';
import { contentSetFiles } from '../../server/plugins/contentSet.js';
import { GameData } from '../../server/match/gamedata.js';
import { applyGirlsBandSolo, computeBonds } from '../../server/match/bondsMeta.js';
import { makeMatch, give, legalTileFor } from '../match/harness.js';
import { officialModeId } from '../../shared/versions.js';
import { setGameData } from '../../server/sim/content/support/index.js';
import { DataSource } from '../../server/sim/simdata.js';
import { CreditPool, SharedBossPool } from '../../server/match/finalAssault.js';
import { makeBattle, chessRec, enemyRec } from '../helpers/battleHarness.js';
import { formatBondEffect, parseRichText, richTextPlain } from '../../public/js/ui/richText.js';
import { fillShowTags } from '../../public/js/ui/showTags.js';
import { createDataStore } from '../../public/js/data.js';
import { composed } from '../helpers/currencyRoster.js';

// The shop shows roster placeholders under this name.
const shown = (name) =>
  name === '星神阿哈'
    ? '星神★阿哈'
    : ['克拉拉', '白厄', '雪衣', '翡翠', '不死途', '帕姆王'].includes(name)
      ? name
      : `${name}[未实现]`;
const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/currency-roster-test/roster.json'), 'utf8'));
// The chess ID of a roster character: its placeholder, or its own plugin once it has one ('012_a' is Blade's normal form).
const rosterChess = (data, key) => {
  const [id, suffix] = key.split('_');
  const own = roster.characters.find((c) => c.id === id).standalonePlugin;
  if (!own) return `chess_x_currency_roster_test_${key}`;
  const prefix = `char_x_${own.replaceAll('-', '_')}_`;
  return Object.values(data.chess).find((c) => c.charId.startsWith(prefix) && c.chessId.endsWith(`_${suffix}`)).chessId;
};
const HUNTER_PLUGINS = ['hsr-kafka', 'hsr-blade', 'hsr-silver-wolf-lv999', 'hsr-firefly', 'hsr-mortenax-blade'];

test('The Grand Restaurant counts bench members and repeats only subsequent gains, banking letters once', (t) => {
  const set = composed(t, ['hsr-mydei', 'hsr-castorice', 'hsr-cyrene'], true);
  const id = 'bond_x_currency_protocol_grand_restaurant';
  const members = Object.values(set.data.chess).filter((c) => !c.isGolden && c.bonds?.includes(id));
  assert.deepEqual(members.map((c) => c.name).sort(), ['万敌', '遐蝶', '昔涟', shown('白厄')].sort());
  const files = contentSetFiles(set);
  for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
    const localized = JSON.parse(files.get('i18n/' + lang + '.json').body.toString('utf8')).files;
    const entry = localized.bonds[id];
    const tag = { en: '<On Acquire>', ja: '<獲得時>', ko: '<획득 시>', 'zh-TW': '<獲得時>' }[lang];
    for (const rank of ['normal', 'elite']) {
      const trait = localized.garrisons['garrison_x_hsr_mydei_' + rank];
      assert.equal(trait.desc.split(tag).length, 3);
      assert.equal(trait.descRaw, trait.desc);
    }
    assert.match(entry.desc, /^<3.*\n.*<[^>]+>.*1.*\n<.*50/);
    if (lang === 'en') assert.equal(entry.name, 'The Grand Restaurant');
  }
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const chess = (n) => rosterChess(set.data, n + '_a');
  const get = (n) => ps.acquireChess(chess(n), { fromPool: false });
  give(h.m, ps, chess('018'), 'hand');
  give(h.m, ps, chess('018'), 'hand');
  give(h.m, ps, chess('043'), 'hand');
  assert.equal(ps.bonds[id].count, 2);
  assert.equal(ps.bonds[id].active, false);
  const third = get('007');
  assert.ok(third);
  assert.equal(ps.bonds[id].active, true);
  assert.equal(ps.privateView().bonds.find((b) => b.bondId === id).countsHand, true);
  // Phainon has no acquisition grant. Exercise a remaining gain template instead.
  assert.equal(ps.layers[id] ?? 0, 0);
  const area = 'bond_x_currency_protocol_area_attack';
  const old = ps.layers[area] ?? 0;
  get('026');
  assert.equal(ps.layers[area], old + 2);
  const letters = () => ps.counters['grandRestaurant:pendingLetters'] ?? 0;
  ps.addLayers(id, 49);
  assert.equal(letters(), 0);
  ps.addLayers(id, 101);
  assert.equal(letters(), 3);
  const i = ps.hand.findIndex((p) => p?.id === chess('043'));
  const [mydei] = ps.hand.splice(i, 1, null);
  ps.recompute();
  assert.equal(ps.bonds[id].active, false);
  ps.hand[i] = mydei;
  ps.recompute();
  assert.equal(letters(), 3);
  ps.hand[i] = null;
  ps.recompute();
  ps.addLayers(id, 50);
  assert.equal(letters(), 3);
  ps.hand[i] = mydei;
  ps.recompute();
  assert.equal(letters(), 4);
  const free = ps.shop.freeRefreshes;
  get('009');
  assert.equal(ps.shop.freeRefreshes, free + 2);
  get('043');
  assert.equal(ps.counters['mydei:pending'], 2);
  get('043');
  assert.equal(ps.counters['mydei:pending'], 4, '2 - 1 + 3, even on merging Mydei');
  get('009');
  assert.equal(ps.shop.freeRefreshes, free + 5);
  assert.equal(ps.counters['mydei:pending'], 3);
  const layers = ps.layers[area];
  get('026');
  assert.equal(ps.layers[area], layers + 3);
  assert.equal(ps.counters['mydei:pending'], 2);
  // Old stacks neither trigger nor carry into Mydei's first grant of a new round.
  h.m.round++;
  get('043');
  assert.equal(ps.counters['mydei:round'], h.m.round);
  assert.equal(ps.counters['mydei:pending'], 2);
});

test('Grand Restaurant transformation snapshots membership after removing the carrier and filling the Bench', (t) => {
  const set = composed(t, ['hsr-mydei', 'hsr-cyrene']);
  const id = 'bond_x_currency_protocol_grand_restaurant';
  const targetBond = 'bond_x_currency_protocol_area_attack';
  const chess = (n) => rosterChess(set.data, n + '_a');
  for (const activates of [false, true]) {
    for (const mydeiBonus of [false, true]) {
      const h = makeMatch({
        data: set.data,
        rules: set.rules,
        mode: 'solo',
        modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
        test: true,
        fake: true,
      }).start();
      t.after(() => h.m.dispose());
      h.toPrep(1, { band: h.m.gd.bandIds()[0] });
      const ps = h.ps('p_0');
      if (mydeiBonus) {
        assert.ok(ps.acquireChess(chess('043'), { fromPool: false }));
        assert.equal(ps.counters['mydei:pending'], 1);
      } else give(h.m, ps, chess('043'));
      give(h.m, ps, chess('018'));

      let carrier;
      if (activates) {
        // Fill the regular Bench with non-members and put the third member in overflow.
        carrier = give(h.m, ps, chess('002'));
        for (let i = 0; i < ps.hand.length; i++) if (!ps.hand[i]) give(h.m, ps, chess('002'), 'hand', i);
        const third = give(h.m, ps, chess('007'), 'temp', ps.temp.length);
        assert.equal(ps.find(third.uid).area, 'temp');
        assert.equal(ps.bonds[id].count, 2);
        assert.equal(ps.bonds[id].active, false);
        // The removed carrier frees a regular slot for the third member before the replacement is acquired.
      } else {
        carrier = give(h.m, ps, chess('007'));
        assert.equal(ps.bonds[id].count, 3);
        assert.equal(ps.bonds[id].active, true);
      }

      const before = ps.layers[targetBond] ?? 0;
      const next = ps.transformChess(carrier, chess('026'));
      assert.ok(next);
      assert.equal(ps.find(carrier.uid), null);
      assert.equal(ps.bonds[id].count, activates ? 3 : 2);
      assert.equal(ps.bonds[id].active, activates);
      assert.equal(ps.layers[targetBond], before + 1 + Number(activates) + Number(mydeiBonus));
      if (mydeiBonus) assert.equal(ps.counters['mydei:pending'], 0);
    }
  }
});

test('Elation rolls at most one paid cover, protects the underlying shop and reserves special rolls for Aha', (t) => {
  const set = composed(t);
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');

  const id = 'bond_x_currency_protocol_elation';
  const activate = (tier) => (ps.bonds[id] = { active: true, tier, count: tier === 1 ? 3 : 5, layers: 0 });
  const covers = () => ps.privateView().shop.slots.filter((s) => s?.miracle);
  let hit = false;
  const chance = t.mock.method(ps.m.rngShop, 'chance', (probability) => {
    assert.equal(probability, 0.25);
    return hit;
  });
  const log = () => ps.privateView().shop.miracleLog;
  const roll = () => {
    const before = chance.mock.callCount();
    ps.rollShop();
    assert.equal(chance.mock.callCount(), before + 1);
    assert.equal(covers().length, Number(hit));
  };
  activate(1);
  assert.deepEqual(log(), []);
  roll();
  hit = true;
  for (let n = 0; n < 30; n++) {
    roll();
    assert.equal(covers().length, 1);
    assert.equal(covers()[0].miracle.grade, 3);
    assert.ok(!covers()[0].miracle.items);
  }
  activate(2);
  const grades = new Set();
  for (let n = 0; n < 50; n++) {
    roll();
    grades.add(covers()[0].miracle.grade);
  }
  assert.deepEqual([...grades].sort(), [3, 5]);
  const slot = ps.shop.slots.findIndex((s) => s?.miracle);
  const original = ps.shop.slots[slot],
    serial = original.miracle.serial;
  original.miracle.id = 'treat';
  const buy = () => h.m.handle('p_0', { t: 'g.miracle', slot, serial });
  ps.funds = 1;
  assert.ok(ps.buy(slot).error);
  assert.ok(buy().error);
  assert.equal(ps.funds, 1);
  assert.deepEqual(log(), []);
  ps.funds = 2;
  assert.deepEqual(buy(), { ok: true });
  assert.equal(ps.funds, 4);
  assert.equal(ps.shop.slots[slot], original);
  assert.ok(!original.sold && !original.miracle);
  assert.ok(buy().error);
  assert.equal(ps.funds, 4);
  hit = false;
  const aha = ps.gd.visibleChess.find((cid) => ps.gd.chess(cid).name === shown('星神阿哈'));
  assert.ok(aha);
  ps.shop.freeRefreshes = 0;
  ps.acquireChess(aha);
  assert.equal(ps.shop.freeRefreshes, 1);
  assert.equal(ps.privateView().shop.refreshPrice, 0);
  ps.funds = 0;
  assert.ok(ps.refresh().ok);
  assert.equal(ps.funds, 0);
  assert.equal(ps.elation.special, 0);
  assert.equal(ps.shop.freeRefreshes, 0);
  assert.equal(ps.privateView().shop.refreshPrice, ps.gd.refreshPrice);
  ps.funds = 5;
  assert.equal(covers().length, ps.shop.slots.length);
  for (const [index, card, gain] of [
    [0, 'rest', 2],
    [1, 'sleep', 5],
  ]) {
    ps.lp = 28;
    const offer = ps.shop.slots[index].miracle;
    offer.id = card;
    const intent = { t: 'g.miracle', slot: index, serial: offer.serial };
    assert.ok(h.m.handle('p_0', intent).ok);
    assert.equal(ps.privateView().lp, 28 + gain);
    assert.equal(h.m.publicView().players[0].lp, 28 + gain);
    assert.ok(h.m.handle('p_0', intent).error);
    assert.equal(ps.lp, 28 + gain);
  }
  ps.shop.freeRefreshes = 1;
  ps.acquireChess(aha);
  assert.equal(ps.shop.freeRefreshes, 2);
  ps.funds = 5;
  assert.ok(ps.refresh().ok);
  assert.equal(ps.funds, 5);
  assert.equal(ps.shop.freeRefreshes, 1);
  assert.equal(covers().length, ps.shop.slots.length);
  assert.equal(ps.elation.special, 0);
  activate(1);
  assert.deepEqual(
    log().map((r) => r.id),
    ['treat', 'rest', 'sleep'],
  );
  const purchase = (index, card) => {
    const offer = ps.shop.slots[index].miracle;
    offer.id = card;
    assert.ok(h.m.handle('p_0', { t: 'g.miracle', slot: index, serial: offer.serial }).ok);
  };
  ps.funds = 30;
  purchase(0, 'champagne');
  purchase(1, 'strike');
  purchase(2, 'twin');
  purchase(3, 'rebate');
  delete ps.bonds[id];
  assert.deepEqual(
    log()
      .slice(-4)
      .map((r) => r.status),
    ['perfect', 'battle', 'purchase', 'rebate'],
  );
  assert.equal(log().at(-4).description, '若完美通关下场战斗，获得3金币。');
  assert.ok(ps.buy(2).ok);
  assert.equal(log().at(-2).status, 'done');
  ps.rollShop();
  assert.equal(log().at(-1).status, 'expired');
  assert.equal(settleElation(ps, true), 3);
  delete ps.bonds[id];
  assert.equal(log(), undefined);
  activate(1);
  assert.equal(log().at(-4).status, 'done');
  startMiracleLog(ps);
  assert.deepEqual(log(), []);
  ps.elation.previous = [aha];
  hit = true;
  ps.rollShop();
  purchase(
    ps.shop.slots.findIndex((s) => s?.miracle),
    'encore',
  );
  delete ps.bonds[id];
  assert.equal(log()[0].remaining, 2);
  startMiracleLog(ps);
  for (const slot of ps.shop.slots) if (slot) slot.frozen = true;
  const pick = t.mock.method(ps.m.rngShop, 'pick');
  ps.rollShop({ keepFrozen: true });
  assert.equal(pick.mock.calls.filter((c) => c.arguments[0] === ps.elation.log[0].ids).length, 0);
  assert.equal(ps.elation.log[0].remaining, 2);
  assert.equal(log()[0].remaining, 2);
  ps.rollShop();
  assert.ok(ps.shop.slots.some((s) => s?.id === aha));
  assert.equal(log()[0].remaining, 1);
  ps.rollShop();
  assert.equal(log(), undefined);
  activate(1);
  assert.equal(log()[0].status, 'done');
  assert.deepEqual(h.logs.error, []);
});

test('Elation preserves all frozen Purple and Gold characters, then restores the ordinary shop', (t) => {
  const set = composed(t, ['hsr-huohuo', 'hsr-serval']); // no placeholder costs 4
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const normal = ps.gd.shopSlots(ps.shop.level);
  assert.ok(normal.item > 0);
  for (const [card, tier] of [
    ['purple', 4],
    ['gold', 5],
  ]) {
    ps.funds = 30;
    ps.shop.slots[0].miracle = { id: card, serial: tier };
    assert.ok(h.m.handle('p_0', { t: 'g.miracle', slot: 0, serial: tier }).ok);
    assert.deepEqual(ps.shop.layout, { chess: normal.chess + normal.item, item: 0 });
    assert.ok(ps.shop.slots.every((s) => s.kind === 'chess' && ps.gd.tierOf(s.id) === tier));
    const before = ps.shop.slots.map((s) => s.id);
    ps.shop.frozen = true;
    for (const s of ps.shop.slots) s.frozen = true;
    ps.endPrep();
    ps.startRound(2);
    assert.deepEqual(
      ps.shop.slots.map((s) => s.id),
      before,
    );
    assert.deepEqual(ps.shop.layout, { chess: normal.chess + normal.item, item: 0 });
    assert.ok(ps.shop.slots.every((s) => s.kind === 'chess' && !s.frozen));
    ps.rollShop({ manual: true });
    assert.deepEqual(ps.shop.layout, normal);
    assert.equal(ps.shop.slots[normal.chess]?.kind, 'item');
  }
});

test('Elation Encore consumes each purchase using its own previous lineup', (t) => {
  const set = composed(t);
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  prepareElation(ps);
  const [a, b] = ps.gd.visibleChess.filter((id) => !ps.gd.isGolden(id));
  assert.notEqual(a, b);
  const buy = (id, serial) => {
    ps.funds = 30;
    ps.elation.previous = [id];
    ps.shop.slots[0].miracle = { id: 'encore', serial };
    assert.ok(h.m.handle('p_0', { t: 'g.miracle', slot: 0, serial }).ok);
  };
  buy(a, 1);
  ps.rollShop();
  assert.equal(ps.shop.slots[0].id, a);
  assert.equal(ps.elation.log[0].remaining, 1);
  buy(b, 2);
  startMiracleLog(ps);
  ps.rollShop();
  assert.equal(ps.shop.slots[0].id, a);
  assert.equal(ps.elation.log[0].status, 'done');
  assert.equal(ps.elation.log[1].remaining, 2);
  ps.rollShop();
  assert.equal(ps.shop.slots[0].id, b);
  assert.equal(ps.elation.log[1].remaining, 1);
  ps.rollShop();
  assert.equal(ps.shop.slots[0].id, b);
  assert.equal(ps.elation.log[1].status, 'done');
});

test('Elation converts damage at its own multiplier from live shared SP, ignores defenses and boosts but pays shields', (t) => {
  const { data } = composed(t, ['hsr-waveflair-aventurine']);
  const id = 'bond_x_currency_protocol_elation';
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    bonds: { [id]: { active: true, tier: 2, layers: 30, count: 5 } },
    units: ['009_a', '021_a', '005_a'].map((key, i) => ({
      chessId: rosterChess(data, key),
      uid: i + 1,
      row: 10,
      col: i + 1,
    })),
  });
  h.step();
  const b = h.b,
    team = b.elation.teams.get('p1');
  const a = h.unit(1),
    other = h.unit(2),
    outsider = h.unit(3);
  const target = h.spawn('enemy_1422_lrsldr', { pos: [1, 1], mods: { hpMul: 1000, speedMul: 0, atkMul: 0 } });
  a.skill.setSpTotal(0);
  team.points = 0;
  a.skill.gainSp(10, 'talent');
  outsider.skill.gainSp(10, 'talent');
  assert.equal(team.points, 10);
  b.emit('hsr:ahaMoment', { ownerId: a.ownerId, duration: 14.3 });
  b.addBuff(other, { key: 'boost', mods: { dmgDealtMul: 3 } });
  b.addBuff(target, { key: 'barrier', shield: 100, mods: { defFlat: 5000, resFlat: 90, dmgTakenMul: 2 } });
  const atk = other.s.atk;
  const hit = (type, scale = 1) => b.dealDamage({ source: other, target, type, amount: atk * scale, isAttack: true });
  assert.ok(Math.abs(hit('phys') - ((830 * 33) / 31 - 100)) < 1e-6);
  a.skill.gainSp(1, 'talent');
  assert.ok(Math.abs(hit('arts') - (830 * 333) / 311) < 1e-6);
  b.emit('hsr:ahaMoment', { ownerId: a.ownerId, duration: 1 });
  assert.equal(team.points, 5.5);
  team.points = 300;
  assert.equal(hit('arts'), 1660);
  assert.equal(b.dealDamage({ source: other, target, type: 'arts', amount: atk, isSkill: true }), 1660);
  // 40% ATK becomes 40% of the Elation base, 250% ATK becomes 250%.
  assert.ok(Math.abs(hit('phys', 0.4) - 664) < 1e-6);
  assert.ok(Math.abs(hit('arts', 2.5) - 4150) < 1e-6);
  // The instance's own scale counts (two 50% hits), a boost from a `hit` handler does not.
  const half = { source: other, target, type: 'phys', amount: atk, mul: 0.5, isAttack: true };
  assert.ok(Math.abs(b.dealDamage(half) - 830) < 1e-6);
  b.on('hit', ({ dmg }) => {
    if (dmg.tags.includes('test:boost')) dmg.amount *= 3;
  });
  const boosted = { source: other, target, type: 'phys', amount: atk, isAttack: true, tags: ['test:boost'] };
  assert.ok(Math.abs(b.dealDamage(boosted) - 1660) < 1e-6);
  // These non-attack paths must retain normal damage calculations during Aha Instant.
  for (const extra of [{ isSkill: true, tags: ['skill', 'dot'] }, { isAttack: true, tags: ['periodic'] }, {}]) {
    const request = { source: other, target, type: 'arts', amount: 0.01, ...extra };
    const until = team.until;
    const during = b.dealDamage(request);
    team.until = 0;
    const outside = b.dealDamage(request);
    team.until = until;
    assert.ok(during < 1);
    assert.equal(during, outside);
  }
  team.points = 300000;
  const high = hit('phys');
  assert.ok(high > 2488 && high < 2490);
  team.tier = 1;
  b.time += 1.1;
  hit('phys');
  assert.equal(team.points, 0);
  assert.equal(b.dealDamage({ source: other, target, type: 'arts', amount: atk, tags: ['elation'] }), 830);
  assert.deepEqual(b.errors, []);
});

test('Elation battle miracles apply on deployment and normal enemy spawn', (t) => {
  const { data } = composed(t);
  const chessId = Object.values(data.chess).find((c) => c.name === shown('克拉拉') && !c.isGolden).chessId;
  const run = (elation) => {
    const h = makeBattle({
      data: new DataSource(data),
      autoFinish: false,
      players: [
        {
          playerId: 'p1',
          seat: 0,
          side: 'L',
          colOffset: 0,
          units: [{ chessId, uid: 1, row: 10, col: 1 }],
          bonds: {},
          elation,
        },
      ],
    });
    h.step();
    const enemy = h.spawn('enemy_1422_lrsldr', { pos: [1, 1] });
    assert.deepEqual(h.b.errors, []);
    const unit = h.unit(1);
    if (elation) {
      assert.ok(unit.findBuff('elation:shield'));
      const { dmgDealtMul, dmgTakenMul } = unit.s;
      h.b.kill(unit);
      assert.ok(h.b.redeploy(unit, { free: true }));
      assert.equal(unit.s.dmgDealtMul, dmgDealtMul);
      assert.equal(unit.s.dmgTakenMul, dmgTakenMul);
      assert.ok(!unit.findBuff('elation:shield'));
    }
    return [h.unit(1).s.dmgDealtMul, h.unit(1).s.dmgTakenMul, enemy.s.maxHp, enemy.hp];
  };
  const base = run(undefined);
  const modified = run({ transfer: 1, guard: 1, strike: 1, shield: 1 });
  for (const [i, ratio] of [1.05, 0.95 * 0.9, 0.9, 0.9].entries())
    assert.ok(Math.abs(modified[i] - base[i] * ratio) < 1e-6, JSON.stringify({ base, modified, i }));
});

test('AoE ATK spreads one debuff, keeps DoT clocks independent and pays fixed True DMG', (t) => {
  const { data } = composed(t, ['hsr-cyrene']);
  const id = 'bond_x_currency_protocol_area_attack';
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    bonds: { [id]: { active: true, tier: 3, count: 5, layers: 30 } },
    units: ['翡翠', '昔涟'].map((name, i) => ({
      chessId: Object.values(data.chess).find((c) => [name, shown(name)].includes(c.name) && !c.isGolden).chessId,
      uid: i + 1,
      row: 10,
      col: i + 1,
    })),
  });
  h.step();
  const b = h.b,
    op = h.unit(1),
    other = h.unit(2);
  const spawn = (col, tag) =>
    h.spawn('enemy_1422_lrsldr', { pos: [1, col], tag, mods: { hpMul: 1000, speedMul: 0, atkMul: 0 } });
  const a = spawn(1),
    near = spawn(2),
    boss = spawn(8, 'boss');
  const state = b.getPlayer(op.ownerId).bonds[id];
  assert.ok(Math.abs(other.findBuff('bond:areaAttack:atk').mods.atkPct - 0.41) < 1e-8);
  const hit = (u = op, extra = {}) => b.dealDamage(u, a, { amount: 10, type: 'arts', isAttack: true, ...extra });
  const payouts = [];
  b.on('damageApplied', ({ dmg, credit, hpRemoved }) => {
    if (dmg.tags.includes('hsr:areaAttack')) {
      assert.equal(credit, op);
      payouts.push(hpRemoved);
    }
  });
  const spreadKeys = [];
  b.on('debuffApplied', ({ buff, spread }) => {
    if (spread) spreadKeys.push(buff.key);
  });
  const applied = [];
  b.on('statusApplied', (c) => applied.push(c.target));
  const chance = b.rng.chance.bind(b.rng);
  let roll = false;
  b.rng.chance = (p) => (p === 0.2 ? roll : chance(p));
  b.applyStatus(a, 'slow', { source: other, duration: 8, value: 0.65 });
  assert.equal(a.findBuff('slow').timeLeft, 10);
  a.findBuff('slow').timeLeft = 6;
  b.applyStatus(near, 'slow', { source: other, duration: 2 });
  b.addBuff(boss, { key: 'shield', shield: 1000, shieldHits: 2 });
  b.addBuff(boss, { key: 'mark', source: other, duration: 8, mods: { dmgTakenMul: 2 } });
  b.addBuff(boss, { key: 'neutral', source: other, duration: 8, debuff: false });
  assert.equal(boss.findBuff('neutral').timeLeft, 8);
  assert.equal(boss.findBuff('mark').timeLeft, 10);
  hit();
  roll = true;
  hit(other);
  hit(op, { type: 'true' });
  hit(op, { tags: ['dot'], isSkill: true });
  assert.deepEqual(payouts, []);
  hit();
  assert.equal(applied.at(-1), boss);
  assert.equal(boss.findBuff('slow').timeLeft, 6);
  assert.equal(boss.findBuff('slow').data.value, 0.65);
  assert.equal(boss.findBuff('shield').shieldHits, 2);
  assert.deepEqual(payouts, [420]);
  const spreads = () => b._evq.filter((e) => e[0] === 'fx' && e[1] === 'areaAttackSpread');
  assert.equal(spreads().length, 1);
  assert.deepEqual(spreads()[0][4], { id: boss.id, from: a.id, startX: a.x, startY: a.y, n: 2 });
  b.removeBuff(a, 'slow');
  boss.isBoss = false;
  boss.def = { ...boss.def, rank: 'NORMAL' };
  b.addBuff(a, { key: 'custom', source: other, duration: 4, mods: { aspd: -10 } });
  hit(op, { isSkill: true, isAttack: false });
  assert.equal(near.findBuff('custom').timeLeft, 5);
  b.removeBuff(a, 'custom');
  const dot = b.applyDot(a, { key: 'burn', source: other, ticks: 4, interval: 1, amount: 20 });
  assert.ok(Math.abs(dot.timeLeft - 5 - b.dt) < 1e-8);
  b.time += 1;
  b._tickBuffs(1, [a]);
  hit();
  const copy = near.findBuff('burn');
  assert.ok(copy && copy !== dot);
  assert.ok(Math.abs(copy.timeLeft - dot.timeLeft) < 1e-8);
  const ticks = [];
  b.on('damageApplied', ({ target, dmg }) => {
    if (dmg.tags.includes('dot')) ticks.push(target.id);
  });
  for (let i = 0; i < 4; i++) {
    b.time += 1;
    b._tickBuffs(1, [a, near]);
  }
  assert.deepEqual(ticks, Array(4).fill([a.id, near.id]).flat());
  assert.ok(!a.findBuff('burn') && !near.findBuff('burn'));
  state.tier = 2;
  b.applyStatus(a, 'stun', { duration: 4 });
  assert.equal(a.findBuff('stun').timeLeft, 4);
  hit();
  assert.equal(payouts.at(-1), 360);
  state.tier = 1;
  hit();
  assert.equal(payouts.length, 4);
  assert.deepEqual(spreadKeys, ['slow', 'custom', 'burn', 'stun']);
  state.tier = 3;
  b.removeBuff(a, 'stun');
  b.addBuff(a, { key: 'notNegative', source: op, tags: ['notDebuff'], duration: 4 });
  hit();
  assert.equal(payouts.length, 4);
  b.applyStatus(a, 'stun', { source: other, duration: 4 });
  near.def = { ...near.def, immune: new Set(['stun']) };
  hit();
  assert.equal(spreads().length, 4);
  assert.equal(spreads().at(-1)[4].n, 0);
  assert.equal(payouts.length, 4);
  b.removeBuff(a, 'stun');
  b.addBuff(a, { key: 'unsafeStateful', source: op, duration: 4, onRemove() {} });
  hit();
  assert.equal(near.findBuff('unsafeStateful'), null);
  assert.equal(payouts.length, 4, 'a callback-bearing effect without a target-specific handler cannot spread');
});

test('Defender bond composes the roster members and localized layer tooltip', async (t) => {
  const id = 'bond_x_currency_protocol_guard';
  const set = composed(t, ['hsr-yunli', 'hsr-fu-xuan', 'hsr-pearl'], true);
  const records = Object.values(set.data.chess);
  const members = records.filter(
    (c) =>
      (c.charId.startsWith('char_x_currency_roster_test_') || c.charId === 'char_x_hsr_phainon_one') &&
      !c.isGolden &&
      c.bonds.includes(id),
  );
  assert.deepEqual(members.map((c) => c.charId.slice(-3)).sort(), ['one']);
  for (const name of ['yunli', 'fu_xuan', 'pearl'])
    assert.ok(records.some((c) => c.charId.startsWith(`char_x_hsr_${name}_`) && c.bonds.includes(id)));
  assert.deepEqual(set.data.bonds[id].thresholds, [2, 3]);
  // Exercise the real lobby bond counter: distinct base characters on the board, not copies or bench pieces.
  const gd = new GameData(set.data, 'mode_multi_normal');
  const [a] = members;
  const b = set.data.chess.chess_x_hsr_pearl_one_a;
  const c = set.data.chess.chess_x_hsr_fu_xuan_one_a;
  assert.ok(a.goldenId && set.data.chess[a.goldenId]);
  const count = (boardIds, benchIds = []) => {
    let uid = 1;
    const piece = (id) => ({ uid: uid++, kind: 'chess', id, items: [] });
    return computeBonds(gd, {
      board: new Map(boardIds.map((id, i) => [`10,${i + 2}`, piece(id)])),
      hand: benchIds.map(piece),
      layers: { [id]: 30 },
    })[id];
  };
  assert.deepEqual(count([a.chessId], [b.chessId, c.chessId]), { count: 1, active: false, tier: 0, layers: 30 });
  assert.deepEqual(count([a.chessId, a.goldenId, a.chessId, b.chessId], [c.chessId]), {
    count: 2,
    active: true,
    tier: 1,
    layers: 30,
  });
  assert.deepEqual(count([a.chessId, b.chessId, c.chessId]), { count: 3, active: true, tier: 2, layers: 30 });
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: set.data.bonds },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')),
  });
  for (const [lang, name, labels] of [
    ['zh', '守护', ['<2人口>', '<3人口>']],
    ['en', 'Defender', ['<2 Members>', '<3 Members>']],
    ['ja', '守護', ['<2人>', '<3人>']],
    ['ko', '수호', ['<2명>', '<3명>']],
    ['zh-TW', '守護', ['<2人口>', '<3人口>']],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.equal(bond.name, name);
    function checkRich(text, plain, highlights) {
      const display = fillShowTags(text, []);
      // RichText uses parseRichText to preserve literal ASCII angle labels, line breaks, and styled spans.
      const segs = parseRichText(display);
      assert.deepEqual(
        segs.filter((s) => s.cls?.includes('autochess.dgreen')).map((s) => s.text),
        labels,
      );
      assert.deepEqual(
        segs.filter((s) => s.cls?.includes('ba.vup')).map((s) => s.text),
        highlights,
      );
      assert.equal(segs.filter((s) => s.br).length, 1);
      const lines = richTextPlain(display).split('\n');
      assert.equal(lines.length, 2);
      for (const [i, label] of labels.entries()) assert.ok(lines[i].startsWith(label), lines[i]);
      assert.equal(richTextPlain(display), plain);
    }
    checkRich(bond.descRaw, bond.desc, ['25%', '1.2%', '2', '0.01']);
    for (const [layers, def, duration] of [
      [0, '25.0%', '2.00'],
      [1, '26.2%', '2.01'],
      [30, '61.0%', '2.30'],
    ]) {
      const text = formatBondEffect(bond, layers);
      assert.doesNotMatch(text, /\{\d+[:}]/);
      checkRich(text, formatBondEffect({ ...bond, effectDescRaw: undefined }, layers), [def, duration]);
    }
  }
});

test('Defender shares field DEF but redeploys each own character only on their first knock-out', (t) => {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_guard';
  const outsider = chessRec({ id: 'outsider', stats: { maxHp: 1000, def: 100, cost: 0 }, skill: null });
  const source = new DataSource({ ...data, chess: { ...data.chess, outsider } });
  const unit = (uid) => ({ chessId: 'outsider', uid, row: 10, col: uid + 3 });
  function field(tier, layers) {
    const h = makeBattle({
      data: source,
      autoFinish: false,
      players: [
        {
          playerId: 'own',
          side: 'L',
          seat: 0,
          bonds: { [id]: { active: tier > 0, tier, layers, count: tier + 1 } },
          units: [unit(1), unit(2)],
        },
        { playerId: 'partner', side: 'R', seat: 1, bonds: {}, units: [unit(3)] },
      ],
    });
    h.step();
    return h;
  }
  for (const [tier, def] of [
    [0, 100],
    [1, 125],
  ]) {
    const h = field(tier, 0);
    assert.equal(h.unit(1).s.def, def);
    h.b.kill(h.unit(1));
    assert.equal(h.unit(1).alive, false);
  }
  const h = field(2, 0);
  h.b.players[0].bonds[id].layers = 30;
  h.step();
  const [a, b, partner] = [1, 2, 3].map((uid) => h.unit(uid));
  for (const u of [a, b, partner]) assert.ok(Math.abs(u.s.def - 161) < 1e-6, u.s.def);
  h.b.kill(partner);
  assert.equal(partner.alive, false);
  h.b.retreat(b);
  assert.equal(b.alive, false);
  assert.ok(h.b.redeploy(b, { free: true }));
  for (const u of [a, b]) {
    const seq = u.deploySeq;
    h.b.kill(u);
    assert.ok(u.deploySeq > seq);
    assert.equal(u.hp, 1000);
    assert.ok(u.s.flags.invulnerable);
    h.b.dealDamage({ target: u, source: null, type: 'true', amount: 100 });
    assert.equal(u.hp, 1000);
    for (const key of ['stun', 'freeze', 'sleep', 'levitate', 'palsy'])
      assert.equal(h.b.applyStatus(u, key, { duration: 1 }), false);
    assert.ok(h.b.applyStatus(u, 'cold', { duration: 1 }));
  }
  h.run(2.2);
  assert.ok(a.s.flags.invulnerable);
  h.run(0.2);
  assert.ok(!a.s.flags.invulnerable);
  assert.ok(h.b.applyStatus(a, 'stun', { duration: 1 }));
  h.b.kill(a);
  assert.equal(a.alive, false);
  assert.deepEqual(h.b.errors, []);

  // An existing higher-priority revival still receives Defender protection without another redeploy.
  const prior = field(2, 0);
  const saved = prior.unit(1);
  let deploys = 0;
  prior.b.on('deploy', ({ unit }) => {
    if (unit === saved) deploys++;
  });
  prior.b.on(
    'death',
    (event) => {
      if (event.unit === saved && prior.b.redeploy(saved, { free: true })) event.revivedBy = 'prior';
    },
    { priority: 11, once: true },
  );
  prior.b.kill(saved);
  assert.equal(saved.alive, true);
  assert.equal(deploys, 1);
  assert.ok(saved.s.flags.invulnerable);
  assert.equal(prior.hooksOf('death').find((event) => event.unit === saved).revivedBy, 'prior');
  prior.b.kill(saved);
  assert.equal(saved.alive, false);
  assert.equal(deploys, 1);
  assert.deepEqual(prior.b.errors, []);
});

test('Defender reads its tiers through an enemy-only or partial-bond DataSource overlay', (t) => {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_guard';
  const outsider = chessRec({ id: 'outsider', stats: { maxHp: 1000, def: 100, cost: 0 }, skill: null });
  const fallback = new DataSource({ ...data, chess: { ...data.chess, outsider } });
  for (const overlay of [{ enemies: { dummy: enemyRec({ key: 'dummy' }) } }, { bonds: { unrelated: {} } }]) {
    const h = makeBattle({
      data: new DataSource(overlay, fallback),
      autoFinish: false,
      bonds: { [id]: { active: true, tier: 2, layers: 30, count: 3 } },
      units: [{ chessId: 'outsider', row: 10, col: 5 }],
    });
    h.b.start();
    const unit = h.unit('outsider');
    assert.ok(Math.abs(unit.s.def - 161) < 1e-6);
    h.b.kill(unit);
    assert.equal(unit.alive, true);
    assert.ok(unit.s.flags.invulnerable);
    h.run(2.2);
    assert.ok(unit.s.flags.invulnerable);
    h.run(0.2);
    assert.ok(!unit.s.flags.invulnerable);
    h.b.kill(unit);
    assert.equal(unit.alive, false);
    assert.deepEqual(h.b.errors, []);
  }
});

test('Defender redeploys Hyacine after Little Ica has been retired, and her skill brings it back', (t) => {
  const { data } = composed(t, ['hsr-hyacine']);
  const id = 'bond_x_currency_protocol_guard';
  for (const elite of [false, true]) {
    const chessId = 'chess_x_hsr_hyacine_one_' + (elite ? 'b' : 'a');
    const h = makeBattle({
      data: new DataSource(data),
      autoFinish: false,
      bonds: { [id]: { active: true, tier: 2, layers: 30, count: 3 } },
      units: [
        { uid: 1, chessId, row: 10, col: 5, dir: 'RIGHT' },
        { uid: 3, chessId: 'chess_x_hsr_phainon_one_a', row: 10, col: 6, dir: 'RIGHT' },
      ],
    });
    h.b.start();
    const hyacine = h.unit(chessId);
    const ally = h.unit('chess_x_hsr_phainon_one_a');
    const foe = h.spawn('dummy', {
      pos: [10, 9],
      routeIndex: 0,
      def: enemyRec({ key: 'dummy', hp: 50000, speed: 0, atk: 0 }),
    });
    const companions = () =>
      h.b.allyUnits.filter((u) => u.ownerUnit === hyacine && u.defId === 'token_x_hsr_hyacine_ica' && u.alive);
    // Only her skill deploys Little Ica.
    hyacine.skill.gainSp(hyacine.skill.spCost, 'talent');
    assert.equal(hyacine.skill.activate('test'), true);
    const [oldIca] = companions();
    assert.ok(oldIca);
    assert.equal(companions().length, 1);

    const time = h.b.time;
    let deploys = 0;
    h.b.on('deploy', ({ unit }) => {
      if (unit === hyacine) deploys++;
    });
    h.b.kill(hyacine, foe);
    assert.equal(h.b.time, time);
    assert.equal(deploys, 1);
    assert.equal(hyacine.alive, true);
    assert.ok(hyacine.s.flags.invulnerable);
    assert.equal(oldIca.alive, false);
    assert.equal(companions().length, 0);

    hyacine.atkCd = 100;
    ally.atkCd = 100;
    h.b.dealDamage({ source: foe, target: ally, amount: 400, type: 'true' });
    hyacine.skill.gainSp(hyacine.skill.spCost, 'talent');
    assert.ok(h.runUntil(() => hyacine.skill.active, 2));
    const [newIca] = companions();
    assert.ok(newIca && newIca !== oldIca);
    h.run(2.4);
    assert.ok(!hyacine.s.flags.invulnerable);
    h.b.kill(hyacine, foe);
    assert.equal(hyacine.alive, false);
    assert.equal(newIca.alive, false);
    assert.equal(companions().length, 0);
    assert.deepEqual(h.b.errors, []);
  }
});

for (const [swapBond, effectId] of [
  ['kazimierzShip', 'bondeffect_kazimierz_2'],
  ['egirShip', 'bondeffect_egir_2'],
]) {
  test(`Defender reserves the first knock-out before the V3 ${swapBond} bench swap`, (t) => {
    const { data } = composed(t);
    const defender = 'bond_x_currency_protocol_guard';
    assert.ok(data.bonds[swapBond]);
    if (swapBond === 'kazimierzShip') assert.equal(data.bonds[swapBond].effectId, effectId);
    const pieces = Array.from({ length: 9 }, (_, i) =>
      chessRec({
        id: 'mixed_' + i,
        bonds: [i < 6 ? swapBond : defender],
        stats: { cost: 0 },
        skill: null,
      }),
    );
    const reserve = chessRec({ id: 'mixed_reserve', bonds: [swapBond], stats: { cost: 0 }, skill: null });
    const source = {
      ...data,
      bonds: { ...data.bonds, [swapBond]: { ...data.bonds[swapBond], effectId } },
      chess: { ...data.chess, ...Object.fromEntries([...pieces, reserve].map((p) => [p.chessId, p])) },
    };
    setGameData(source);
    t.after(() => setGameData(null));
    const h = makeBattle({
      data: new DataSource(source),
      autoFinish: false,
      players: [
        {
          playerId: 'p1',
          side: 'L',
          seat: 0,
          bonds: {
            [defender]: { count: 3, active: true, tier: 2, layers: 30 },
            [swapBond]: { count: 6, active: true, tier: 2, layers: 0 },
          },
          contentInfo: {
            handPieces: [{ slot: 3, id: reserve.chessId, bonds: [swapBond], position: 'MELEE' }],
          },
          units: pieces.map((p, i) => ({ chessId: p.chessId, row: 10 + Math.floor(i / 6), col: 3 + (i % 6) })),
        },
      ],
    });
    h.b.start();
    const u = h.unit(pieces[0].chessId);
    assert.ok(u.alive && u.deployed);
    const reserveOnField = () => h.b.allyUnits.some((a) => a.defId === reserve.chessId && a.alive);
    const time = h.b.time;
    h.b.kill(u);
    assert.equal(h.b.time, time);
    assert.ok(u.alive && u.deployed && !u.removed);
    assert.ok(u.s.flags.invulnerable);
    assert.equal(reserveOnField(), false);
    const event = h.hooksOf('death').find((event) => event.unit === u);
    assert.equal(event.revivedBy, 'defender');
    assert.equal(event.revivePending, undefined);
    h.run(2.4);
    assert.ok(!u.s.flags.invulnerable);
    h.b.kill(u);
    assert.equal(u.alive, false);
    assert.equal(u.removed, true);
    assert.equal(reserveOnField(), true);
    assert.deepEqual(h.b.errors, []);
  });
}

test('Follow-Up counts roster and standalone members and localizes all three tiers', async (t) => {
  const id = 'bond_x_currency_protocol_follow_up';
  const set = composed(t, ['hsr-feixiao', 'hsr-mydei', 'hsr-robin', 'hsr-tribbie'], true);
  const records = Object.values(set.data.chess);
  const members = records.filter(
    (c) =>
      (c.charId.startsWith('char_x_currency_roster_test_') || c.charId === 'char_x_hsr_xueyi_one') &&
      !c.isGolden &&
      c.bonds.includes(id),
  );
  assert.deepEqual(members.map((c) => c.charId.slice(-3)).sort(), ['one']);
  assert.ok(records.some((c) => c.charId.startsWith('char_x_hsr_feixiao') && c.bonds.includes(id)));
  assert.deepEqual(set.data.bonds[id].thresholds, [2, 3, 5]);
  // Exercise the real lobby bond counter: distinct base characters on the board, not copies or bench pieces.
  const gd = new GameData(set.data, 'mode_multi_normal');
  const [a] = members;
  const b = set.data.chess.chess_x_hsr_tribbie_one_a;
  const c = records.find((r) => r.charId.startsWith('char_x_hsr_robin_') && !r.isGolden);
  assert.ok(c.bonds.includes(id));
  assert.ok(a.goldenId && set.data.chess[a.goldenId]);
  const count = (boardIds, benchIds = []) => {
    let uid = 1;
    const piece = (id) => ({ uid: uid++, kind: 'chess', id, items: [] });
    return computeBonds(gd, {
      board: new Map(boardIds.map((id, i) => [`10,${i + 2}`, piece(id)])),
      hand: benchIds.map(piece),
      layers: { [id]: 30 },
    })[id];
  };
  assert.deepEqual(count([a.chessId], [b.chessId, c.chessId]), { count: 1, active: false, tier: 0, layers: 30 });
  assert.deepEqual(count([a.chessId, a.goldenId, a.chessId, b.chessId], [c.chessId]), {
    count: 2,
    active: true,
    tier: 1,
    layers: 30,
  });
  assert.deepEqual(count([a.chessId, b.chessId, c.chessId]), { count: 3, active: true, tier: 2, layers: 30 });
  const all = records.filter((c) => !c.isGolden && c.bonds?.includes(id));
  assert.equal(all.length, 5);
  assert.equal(count(all.map((c) => c.chessId)).tier, 3);
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: set.data.bonds },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')),
  });
  for (const [lang, name, labels] of [
    ['zh', '追击', ['<2人口>', '<3人口>', '<5人口>']],
    ['en', 'Follow-Up', ['<2 Members>', '<3 Members>', '<5 Members>']],
    ['ja', '追加攻撃', ['<2人>', '<3人>', '<5人>']],
    ['ko', '추가 공격', ['<2명>', '<3명>', '<5명>']],
    ['zh-TW', '追擊', ['<2人口>', '<3人口>', '<5人口>']],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.equal(bond.name, name);
    function checkRich(text, plain, highlights) {
      const display = fillShowTags(text, []);
      // RichText uses parseRichText to preserve literal ASCII angle labels, line breaks, and styled spans.
      const segs = parseRichText(display);
      assert.deepEqual(
        segs.filter((s) => s.cls?.includes('autochess.dgreen')).map((s) => s.text),
        labels,
      );
      assert.deepEqual(
        segs.filter((s) => s.cls?.includes('ba.vup')).map((s) => s.text),
        highlights,
      );
      assert.equal(segs.filter((s) => s.br).length, 2);
      const lines = richTextPlain(display).split('\n');
      assert.equal(lines.length, 3);
      for (const [i, label] of labels.entries()) assert.ok(lines[i].startsWith(label), lines[i]);
      assert.equal(richTextPlain(display), plain);
    }
    checkRich(bond.descRaw, bond.desc, ['10', '0.8', '100', '0.2', '10%']);
    for (const [layers, speed, ko] of [
      [0, '10.0', '100.0'],
      [1, '10.8', '100.2'],
      [30, '34.0', '106.0'],
    ]) {
      const text = formatBondEffect(bond, layers);
      assert.doesNotMatch(text, /\{\d+[:}]/);
      checkRich(text, formatBondEffect({ ...bond, effectDescRaw: undefined }, layers), [speed, ko, '10%']);
    }
  }
});

test('Follow-Up aura and KO use the active owner, actual hits and the finishing damage source', (t) => {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_follow_up';
  const member = chessRec({ id: 'member', bonds: [id], stats: { cost: 0, aspd: 100 }, skill: null });
  const other = chessRec({ id: 'other', stats: { cost: 0, aspd: 100 }, skill: null });
  const target = enemyRec({ key: 'dummy', hp: 5000, speed: 0 });
  const h = makeBattle({
    data: new DataSource({
      ...data,
      chess: { ...data.chess, member, other },
      enemies: { ...data.enemies, dummy: target },
    }),
    autoFinish: false,
    players: [
      {
        playerId: 'own',
        seat: 0,
        side: 'L',
        bonds: { [id]: { tier: 0, active: false, layers: 0 } },
        units: [
          { uid: 1, chessId: 'member', row: 10, col: 4 },
          { uid: 2, chessId: 'other', row: 10, col: 5 },
          { uid: 3, chessId: 'member', row: 10, col: 6 },
          { uid: 4, chessId: 'other', row: 11, col: 5 },
        ],
      },
      { playerId: 'partner', seat: 1, side: 'R', bonds: {}, units: [{ uid: 5, chessId: 'member', row: 9, col: 4 }] },
    ],
  });
  h.step();
  const b = h.b;
  const [a, otherOp, c, diagonal, partner] = [1, 2, 3, 4, 5].map((n) => h.unit(n));
  const state = b.getPlayer('own').bonds[id];
  const spawn = (hp, tag) => {
    const e = h.spawn('dummy', { pos: [1, 1], tag });
    e.hp = hp;
    return e;
  };
  const hit = (source, target, amount, opts = {}) =>
    b.dealDamage({ source, target, type: 'arts', amount, isAttack: true, ...opts });
  assert.equal(a.s.aspd, 100);
  Object.assign(state, { active: true, tier: 1 });
  h.step();
  assert.deepEqual(
    [a, otherOp, c, diagonal, partner].map((u) => u.s.aspd),
    [110, 110, 110, 100, 110],
  );
  const low = spawn(80);
  hit(a, low, 1);
  assert.equal(low.hp, 79);
  Object.assign(state, { layers: 30, tier: 2 });
  h.step();
  assert.equal(otherOp.s.aspd, 134);
  const immune = spawn(100);
  hit(otherOp, immune, 1);
  hit(partner, immune, 1);
  hit(a, immune, 1, { type: 'true' });
  hit(a, immune, 1, { tags: ['dot'] });
  hit(a, immune, 1, { tags: ['periodic'] });
  hit(a, immune, 1, { attackType: 'BUFF' });
  hit(a, immune, 1, { isAttack: false });
  assert.equal(immune.hp, 93);
  const enemy = spawn(222);
  hit(a, enemy, 5);
  hit(c, enemy, 5, { isAttack: false, isSkill: true });
  assert.equal(enemy.hp, 212);
  assert.deepEqual(b.snapshot().ko, [[enemy.id, 212 / enemy.s.maxHp]]);
  const executions = () => h.eventsOf('fx').filter((e) => e[1] === 'followUpKo');
  assert.equal(executions().length, 0);
  assert.ok(enemy.alive);
  const kills = [];
  b.on('kill', ({ victim, killer }) => kills.push([victim.id, killer.id]));
  hit(otherOp, enemy, 1, { type: 'true' });
  assert.deepEqual(kills, [[enemy.id, otherOp.id]]);
  assert.equal(b.snapshot().ko, undefined);
  assert.deepEqual(
    executions().map((e) => e[4].id),
    [enemy.id],
  );
  hit(otherOp, low, 500);
  assert.equal(executions().length, 1);
  const boss = spawn(54, 'boss');
  hit(a, boss, 1);
  assert.equal(boss.hp, 53);
  hit(otherOp, boss, 1);
  assert.ok(!boss.alive);
  state.tier = 3;
  const strong = spawn(215);
  hit(a, strong, 100);
  assert.ok(!strong.alive);
  const big = spawn(158, 'boss');
  hit(a, big, 100);
  assert.equal(big.hp, 58);
  hit(otherOp, big, 1);
  assert.ok(!big.alive);
  b.retreat(a);
  assert.equal(partner.s.aspd, 100);
  assert.equal(otherOp.s.aspd, 134);
  b.retreat(c);
  assert.equal(otherOp.s.aspd, 100);
  assert.deepEqual(b.errors, []);
});

function followUpReviewBattle(t, sharedBoss = null) {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_follow_up';
  const member = chessRec({ id: 'member', bonds: [id], stats: { cost: 0, aspd: 100 }, skill: null });
  const other = chessRec({ id: 'other', stats: { cost: 0, aspd: 100 }, skill: null });
  const composedSource = new DataSource({ ...data, chess: { ...data.chess, member, other } });
  const dummy = enemyRec({ key: 'dummy', hp: 1000, speed: 0 });
  const row = sharedBoss ? 3 : 10;
  const h = makeBattle({
    kind: sharedBoss ? 'boss' : 'normal',
    sharedBoss,
    data: new DataSource({ enemies: { dummy } }, composedSource),
    autoFinish: false,
    bonds: { [id]: { active: true, tier: 2, layers: 0 } },
    units: [
      { uid: 1, chessId: 'member', row, col: 4 },
      { uid: 2, chessId: 'other', row, col: 5 },
    ],
  });
  h.step();
  const a = h.unit(1);
  const otherOp = h.unit(2);
  const target = h.spawn('dummy', { pos: [row - 1, 8], ...(sharedBoss ? { tag: 'boss' } : {}) });
  const hit = (source, amount, opts = {}) =>
    h.b.dealDamage({ source, target, type: 'arts', amount, isAttack: true, ...opts });
  const executions = () => h.eventsOf('fx').filter((e) => e[1] === 'followUpKo');
  return { h, a, otherOp, target, hit, executions };
}

test('combat statistics: a Follow-Up execution is HP Loss and the hit that caused it stays Normal / Basic', (t) => {
  const { h, a, target, hit, executions } = followUpReviewBattle(t);
  const read = trackCombat(h.b);
  target.hp = 100;
  hit(a, 30);
  assert.equal(executions().length, 1);
  assert.equal(target.alive, false);
  const row = read().rows.find((r) => r.uid === a.uid);
  assert.equal(row.damage, 100);
  assert.equal(row.damage, a.stats.dmg);
  assert.equal(row.split.damage.mechanic.normal, 30);
  assert.equal(row.split.damage.mechanic.hpLoss, 70);
  assert.equal(row.split.damage.route.basic, 30);
  assert.equal(row.split.damage.route.other, 70);
  read.stop();
});

test('Follow-Up works through an enemies-only override and keeps KO if HP loss fails', (t) => {
  const { h, a, otherOp, target, hit, executions } = followUpReviewBattle(t);
  assert.equal(a.s.aspd, 110);
  assert.equal(otherOp.s.aspd, 110);
  target.hp = 101;
  assert.equal(hit(a, 1), 1);
  assert.equal(target.hp, 100);
  assert.equal(target.mem.followUpKo, 100);
  assert.equal(executions().length, 0, 'HP equal to KO does not execute');
  h.b.addBuff(target, { key: 'immune:test', flags: { noHpLoss: true } });
  hit(otherOp, 1);
  assert.ok(target.alive);
  assert.equal(target.hp, 99);
  assert.equal(target.mem.followUpKo, 100);
  assert.equal(executions().length, 0, 'failed execution emits no FX');
  h.b.removeBuff(target, 'immune:test');
  const kills = [];
  h.b.on('kill', ({ victim, killer }) => kills.push([victim.id, killer.id]));
  let prevented = false;
  h.b.on('fatal', (ctx) => {
    if (ctx.unit !== target || prevented) return;
    prevented = true;
    ctx.prevented = true;
    target.hp = 10;
  });
  hit(otherOp, 1, { type: 'true' });
  assert.ok(prevented);
  assert.ok(target.alive);
  assert.equal(target.hp, 10);
  assert.equal(target.mem.followUpKo, 100);
  assert.equal(executions().length, 0, 'fatal prevention retains KO and emits no FX');
  assert.deepEqual(kills, []);
  hit(otherOp, 1, { type: 'true' });
  assert.equal(target.alive, false);
  assert.equal(target.mem.followUpKo, undefined);
  assert.deepEqual(kills, [[target.id, otherOp.id]]);
  assert.equal(executions().length, 1);
  assert.deepEqual(h.b.errors, []);
});

test('Follow-Up replay only executes after crossing the acknowledged shared boss damage', (t) => {
  const pool = new SharedBossPool(1000);
  pool.damage('p1', 960);
  const creditPool = new CreditPool(pool, { acked: 960 });
  const { h, a, otherOp, target, hit, executions } = followUpReviewBattle(t, creditPool);
  assert.equal(target.bossPool, creditPool);
  assert.equal(pool.hp, 40);
  const seen = [];
  const kills = [];
  h.b.on('damageApplied', ({ target: victim, hpRemoved, liveHpRemoved }) => {
    if (victim === target) seen.push([hpRemoved, liveHpRemoved]);
  });
  h.b.on('kill', ({ victim, killer }) => kills.push([victim.id, killer.id]));
  assert.equal(hit(a, 6), 6);
  assert.equal(pool.hp, 40);
  assert.ok(target.alive);
  assert.equal(creditPool.cum, 6);
  assert.equal(target.mem.followUpKo, 50);
  assert.equal(executions().length, 0);
  assert.equal(hit(otherOp, 955, { type: 'true' }), 955);
  assert.deepEqual(seen, [
    [6, 0],
    [955, 1],
  ]);
  assert.equal(creditPool.cum, 1000);
  assert.equal(pool.hp, 0);
  assert.equal(target.alive, false);
  assert.equal(target.mem.followUpKo, undefined);
  assert.deepEqual(kills, [[target.id, otherOp.id]]);
  assert.equal(executions().length, 1);
  assert.equal(h.result().perPlayer.p1.bossDamage, 40);
  assert.equal(h.result().perPlayer.p1.damageDealt, 1000);
  assert.deepEqual(h.b.errors, []);
});

test('Summon activates from distinct deployed members and only buffs declared summons', (t) => {
  const set = composed(t, ['hsr-topaz', 'hsr-jing-yuan', 'hsr-cyrene']);
  const id = 'bond_x_currency_protocol_summon';
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const members = ['048_a', '049_a', '018_a'].map((key) => set.data.chess[rosterChess(set.data, key)]);
  const deploy = ({ chessId }) => give(h.m, ps, chessId, 'board', legalTileFor(h.m, ps, chessId));
  deploy(members[0]);
  assert.equal(ps.bonds[id].tier, 0);
  deploy(members[1]);
  assert.equal(ps.bonds[id].tier, 1);
  const input = ps.battleInput();
  deploy(members[2]);
  assert.equal(ps.bonds[id].tier, 2);
  const field = makeBattle({ data: new DataSource(set.data), players: [input], autoFinish: false });
  field.step();
  const b = field.b,
    owner = b.allyUnits[0];
  const token = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/hsr-aglaea/data/token.json'), 'utf8')).entries[0]
    .value;
  const spawn = (def, col) =>
    b.spawnToken(owner, token.tokenId, 10, col, { def, companion: true, position: { x: owner.x, y: owner.y } });
  const sprite = spawn(token, 3),
    device = spawn({ ...token, kind: 'device' }, 4),
    unknown = spawn({ ...token, kind: undefined }, 5);
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);
  const control = makeBattle({
    data: new DataSource(set.data),
    players: [{ ...input, bonds: { ...input.bonds, [id]: { active: false, tier: 0, count: 1, layers: 0 } } }],
    autoFinish: false,
  });
  control.step();
  const unbuffed = control.b.allyUnits[0];
  close(owner.s.maxHp, unbuffed.s.maxHp);
  close(owner.s.atk, unbuffed.s.atk);
  const normal = control.b.spawnToken(unbuffed, token.tokenId, 10, 3, {
    def: token,
    companion: true,
    position: { x: unbuffed.x, y: unbuffed.y },
  });
  close(normal.s.atk, 140);
  close(normal.s.maxHp, 1500);
  close(sprite.s.atk, 168);
  close(sprite.s.maxHp, 1800);
  close(sprite.hp, 1800);
  close(device.s.maxHp, 1500);
  close(unknown.s.atk, 140);
  sprite.hp = 900;
  b.getPlayer(owner.ownerId).bonds[id].layers = 30;
  field.step();
  close(sprite.s.maxHp, 2160);
  close(sprite.hp, 1080);
  close(sprite.s.atk, 201.6);
  assert.match(richTextPlain(formatBondEffect(set.data.bonds[id], 60)), /68(?:\.0)?%.*8名/s);
  assert.match(formatBondEffect(set.data.bonds[id], 30), /44(\.0)?%/);
  assert.deepEqual(b.errors, []);
});

test('Summon counts distinct attackers per enemy, caps at 6 + floor(layers / 30) and excludes ship and train', (t) => {
  const { data } = composed(t, ['hsr-cyrene']);
  const id = 'bond_x_currency_protocol_summon';
  const chessId = Object.values(data.chess).find((c) => c.name === '昔涟' && !c.isGolden).chessId;
  const units = Array.from({ length: 7 }, (_, i) => ({ uid: i + 1, chessId, row: 10, col: i + 1 }));
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        side: 'L',
        units: units.slice(0, 6),
        bonds: {
          [id]: { active: true, tier: 2, count: 3, layers: 29 },
          bond_x_currency_protocol_xianzhou_fleet: { active: true, tier: 1, count: 3, layers: 0 },
        },
        starskiff: { items: [] },
      },
      { playerId: 'p2', seat: 1, side: 'R', units: units.slice(6), bonds: {} },
    ],
  });
  h.step();
  const b = h.b,
    first = h.unit(1);
  const spawn = () => h.spawn('enemy_1422_lrsldr', { pos: [1, 1], mods: { hpMul: 1000, defFlat: 100 } });
  const target = spawn(),
    other = spawn(),
    base = target.s.def;
  const hit = (source, extra = {}) =>
    b.dealDamage({ source, target, type: 'true', amount: 10, isAttack: true, ...extra });
  const check = (n) => {
    assert.ok(Math.abs(target.s.def - base * (1 - 0.03 * n)) < 1e-6, target.s.def + ' vs ' + base + ' at ' + n);
    assert.ok(Math.abs(target.s.dmgDealtMul - (1 - 0.01 * n)) < 1e-6);
  };
  const ship = b.starskiffs[0];
  assert.equal(ship.s.atk, ship.base.atk);
  hit(ship);
  hit(null, { credit: first, tags: ['bond:trailblazeSilverRail'] });
  hit(first, { tags: ['dot'] });
  check(0);
  hit(first);
  hit(first);
  check(1);
  const def = { kind: 'summon', stats: { maxHp: 100, atk: 100 } };
  const spawnPet = (u) => b.spawnToken(u, 'pet', 10, 1, { def, companion: true, position: { x: u.x, y: u.y } });
  b.recordEvents = true;
  const start = b._evq.length;
  const pet = spawnPet(first),
    allyPet = spawnPet(h.unit(7));
  assert.deepEqual(
    b._evq
      .slice(start)
      .filter((e) => e[1] === 'summonEntry')
      .map((e) => e[4].id),
    [pet.id],
  );
  assert.equal(allyPet.s.maxHp, 100);
  hit(pet);
  hit(pet);
  check(2);
  hit(spawnPet(first));
  check(3);
  hit(h.unit(7));
  check(4);
  for (let i = 2; i <= 6; i++) hit(h.unit(i));
  check(6);
  assert.equal(other.s.def, base);
  b.getPlayer('p1').bonds[id].layers = 30;
  h.step();
  check(7);
  assert.deepEqual(b.snapshot().summonCounts, [[target.id, 7, 7]]);
  const counter = b.dealDamage({ source: target, target: first, type: 'true', amount: 100, isAttack: true });
  assert.ok(Math.abs(counter - 93) < 1e-6);
  const physical = b.dealDamage({ source: first, target, type: 'phys', amount: 1000, isAttack: true });
  assert.ok(Math.abs(physical - (1000 - base * 0.79)) < 1e-6);
  assert.deepEqual(b.errors, []);
});

test('Summon weakening spreads through AoE ATK and deduplicates overlapping attackers', (t) => {
  const { data } = composed(t, ['hsr-cyrene']);
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    bonds: {
      bond_x_currency_protocol_area_attack: { active: true, tier: 2, count: 3, layers: 0 },
      bond_x_currency_protocol_summon: { active: true, tier: 2, count: 3, layers: 0 },
    },
    units: ['翡翠', '昔涟', '雪衣'].map((name, i) => ({
      chessId: Object.values(data.chess).find((c) => [name, shown(name)].includes(c.name) && !c.isGolden).chessId,
      uid: i + 1,
      row: 10,
      col: i + 1,
    })),
  });
  h.step();
  const b = h.b;
  const spawn = (col) => h.spawn('enemy_1422_lrsldr', { pos: [1, col], mods: { hpMul: 1000, defFlat: 100 } });
  const a = spawn(1),
    other = spawn(2);
  const hit = (n, target, type = 'true') => b.dealDamage(h.unit(n), target, { amount: 100, type, isAttack: true });
  hit(1, a);
  hit(2, a);
  hit(2, other);
  hit(3, other);
  const chance = b.rng.chance.bind(b.rng);
  b.rng.chance = (p) => p === 0.2 || chance(p);
  const spread = [];
  b.on('debuffApplied', (e) => {
    if (e.spread) spread.push(e.target.id);
  });
  hit(1, a, 'arts');
  assert.deepEqual(spread, [other.id]);
  hit(1, other);
  assert.deepEqual(a.mem.summonCount, [2, 6]);
  assert.deepEqual(other.mem.summonCount, [3, 6]);
  assert.equal(other.s.dmgDealtMul, 0.97);
  assert.equal(other.findBuff('bond:hsr:summon:weaken').mods.defPct, -0.09);

  // A higher-priority damageApplied listener may kill the victim before Summon runs.
  const dead = spawn(3);
  b.on(
    'damageApplied',
    ({ target }) => {
      if (target === dead) b.kill(target);
    },
    { priority: 100 },
  );
  hit(1, dead);
  assert.equal(dead.alive, false);
  assert.equal(dead.mem.summonCount, undefined);
  const old = other.findBuff('bond:hsr:summon:weaken');
  assert.equal(old.onSpread({ battle: b, unit: other, target: dead, buff: old }), false);
  assert.equal(dead.mem.summonCount, undefined);

  const applications = [];
  b.on('debuffApplied', (e) => {
    if (e.buff.key === 'bond:hsr:summon:weaken') applications.push(e.target.id);
  });
  b.players[0].bonds.bond_x_currency_protocol_summon.layers = 30;
  b.emit('tick', {});
  assert.deepEqual(a.mem.summonCount, [2, 7]);
  assert.deepEqual(other.mem.summonCount, [3, 7]);
  assert.equal(other.findBuff('bond:hsr:summon:weaken'), old);
  assert.deepEqual(applications, []);
  assert.equal(dead.mem.summonCount, undefined);
  assert.deepEqual(b.errors, []);
});

test('Summon live cap is resolved once in all five locales', async (t) => {
  const set = composed(t, [], true);
  const id = 'bond_x_currency_protocol_summon';
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: set.data.bonds },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get('i18n/' + lang + '.json').body.toString('utf8')),
  });
  for (const [lang, tail] of [
    ['zh', '每30层'],
    ['en', 'per 30 stacks'],
    ['ja', '30層ごと'],
    ['ko', '30중첩마다'],
    ['zh-TW', '每30層'],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.ok(bond.desc.includes(tail));
    assert.ok(bond.descRaw.includes(tail));
    assert.ok(!bond.effectDesc.includes(tail));
    assert.ok(!bond.effectDescRaw.includes(tail));
    const effect = richTextPlain(formatBondEffect(bond, 60));
    assert.match(effect, /68(?:[.]0)?%/);
    assert.match(effect, /8/);
    assert.ok(!effect.includes(tail));
  }
});

test('Dreamweave counts the five distinct board members through a match and localizes the live share', async (t) => {
  const id = 'bond_x_currency_protocol_dreamweave';
  const set = composed(
    t,
    ['hsr-black-swan', 'hsr-evernight-test', 'hsr-sparkle', 'hsr-the-dahlia', 'hsr-acheron'],
    true,
  );
  assert.equal(set.data.bonds[id].isCore, true);
  const { data } = set;
  const match = makeMatch({
    data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => match.m.dispose());
  match.toPrep(1, { band: match.m.gd.bandIds()[0] });
  const ps = match.ps('p_0');
  const members = Object.values(data.chess).filter((c) => !c.isGolden && c.bonds?.includes(id));
  assert.deepEqual(members.map((c) => c.name).sort(), ['长夜月', '黑天鹅', '花火', '大丽花', '黄泉'].sort());
  const deploy = (chessId) => {
    const tile = legalTileFor(match.m, ps, chessId);
    give(match.m, ps, chessId, 'board', tile);
    return tile.join(',');
  };
  deploy(members[0].chessId);
  const duplicate = deploy(members[0].goldenId);
  give(match.m, ps, members[1].chessId, 'hand');
  assert.equal(ps.bonds[id].tier, 0);
  ps.board.delete(duplicate);
  for (const member of members.slice(1, 4)) {
    deploy(member.chessId);
    assert.equal(ps.bonds[id].tier, 1);
  }
  deploy(members[4].chessId);
  assert.equal(ps.bonds[id].tier, 2);
  const h = makeBattle({ data: new DataSource(data), players: [ps.battleInput()] });
  h.step();
  assert.deepEqual(h.b.errors, []);
  // Every pair of the five members. Evernight's summon may add a link of its own, depending on the tiles.
  const ops = new Set(h.b.allyUnits.filter((u) => u.kind === 'op').map((u) => u.id));
  assert.equal(ops.size, 5);
  assert.equal(h.snapshot().dreamweave.filter((pair) => pair.every((unit) => ops.has(unit))).length, 10);
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: data.bonds },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')),
  });
  for (const [lang, label] of [
    ['zh', '人口'],
    ['en', ' Members'],
    ['ja', '人'],
    ['ko', '명'],
    ['zh-TW', '人口'],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.equal(richTextPlain(fillShowTags(bond.descRaw, [])), bond.desc);
    const effect = richTextPlain(formatBondEffect(bond, 50));
    assert.ok(effect.startsWith(`<2${label}>`) && effect.includes(`\n<5${label}>`), effect);
    assert.match(effect, /40\.0%[^]*40\.0(?!%)/);
  }
});

test('Elation does not put new ordinary Miracles over frozen characters', (t) => {
  const set = composed(t);
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const id = 'bond_x_currency_protocol_elation';
  const activate = () => (ps.bonds[id] = { active: true, tier: 1, count: 3, layers: 0 });
  t.mock.method(ps.m.rngShop, 'chance', () => true);
  const freeze = () => {
    ps.shop.frozen = true;
    for (const s of ps.shop.slots) if (s) s.frozen = true;
  };
  const covers = () => ps.shop.slots.flatMap((s, i) => (s?.miracle ? [i] : []));
  freeze();
  const before = ps.shop.slots.map((s) => s?.id);
  ps.endPrep();
  activate();
  ps.startRound(2);
  assert.deepEqual(
    ps.shop.slots.map((s) => s?.id),
    before,
  );
  assert.deepEqual(covers(), []);

  // Existing covers on kept slots survive, without drawing another cover.
  const first = ps.shop.slots.findIndex((s) => s?.kind === 'chess');
  assert.ok(first >= 0);
  ps.shop.slots[first].miracle = { id: 'treat', serial: 123 };
  freeze();
  activate();
  ps.rollShop({ keepFrozen: true });
  assert.deepEqual(covers(), [first]);
  assert.deepEqual(ps.shop.slots[first].miracle, { id: 'treat', serial: 123 });

  // With only one fresh character slot, the forced roll can only cover it.
  delete ps.shop.slots[first].miracle;
  const fresh = ps.shop.slots.findIndex((s, i) => i !== first && s?.kind === 'chess');
  assert.ok(fresh >= 0);
  freeze();
  ps.shop.slots[fresh].frozen = false;
  ps.rollShop({ keepFrozen: true });
  assert.deepEqual(covers(), [fresh]);
});

test('Little Giants counts six roster characters, excludes duplicates and shows live bonuses', async (t) => {
  const set = composed(t, ['hsr-sparkle', 'hsr-fu-xuan', 'hsr-huohuo', 'hsr-tribbie', 'hsr-cerydra'], true),
    id = 'bond_x_currency_protocol_little_giants';
  const members = Object.values(set.data.chess).filter((c) => !c.isGolden && c.bonds?.includes(id));
  assert.deepEqual(
    members.map((x) => x.name).sort(),
    ['花火', '符玄', '藿藿', '缇宝', '刻律德菈', ...['克拉拉'].map(shown)].sort(),
  );
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: set.data.bonds },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')),
  });
  for (const [lang, name, labels] of [
    ['zh', '小小巨人', ['<2人口>', '<3人口>']],
    ['en', 'Little Giants', ['<2 Members>', '<3 Members>']],
    ['ja', '小さな巨人', ['<2人>', '<3人>']],
    ['ko', '작은 거인', ['<2명>', '<3명>']],
    ['zh-TW', '小小巨人', ['<2人口>', '<3人口>']],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.equal(bond.name, name);
    assert.equal(richTextPlain(bond.descRaw), bond.desc);
    assert.deepEqual(
      parseRichText(bond.effectDescRaw)
        .filter((s) => s.cls?.includes('autochess.dgreen'))
        .map((s) => s.text),
      labels,
    );
    for (const [layers, dmg, protect] of [
      [0, '20.0%', '15.0%'],
      [30, '32.0%', '18.0%'],
      [400, '180.0%', '50.0%'],
    ]) {
      const text = richTextPlain(formatBondEffect(bond, layers));
      assert.ok(text.includes(dmg) && text.includes(protect), text);
    }
  }
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const deploy = (id) => {
    const chess = rosterChess(set.data, id);
    const tile = legalTileFor(h.m, ps, chess);
    give(h.m, ps, chess, 'board', tile);
    return tile.join(',');
  };

  deploy('002_a');
  deploy('002_b');
  assert.equal(ps.bonds[id].tier, 0);
  deploy('038_a');
  assert.equal(ps.bonds[id].tier, 1);
  deploy('057_a');
  assert.equal(ps.bonds[id].tier, 2);
});

test('Little Giants expands diagonally, overlaps once, respects stronger Shelter and expires', (t) => {
  const { data } = composed(t, ['hsr-cerydra']),
    id = 'bond_x_currency_protocol_little_giants';
  const units = [
    [10, 3],
    [10, 5],
    [10, 4],
    [9, 4],
    [10, 7],
  ];
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    bonds: { [id]: { active: true, tier: 1, count: 2, layers: 0 } },
    units: units.map(([row, col], i) => ({
      row,
      col,
      uid: i + 1,
      chessId: rosterChess(data, (['002', '057'][i] ?? '005') + '_a'),
    })),
  });
  h.b.recordEvents = true;
  h.step();
  const b = h.b,
    a = h.unit(1),
    other = h.unit(2),
    target = h.unit(3),
    diagonal = h.unit(4);
  function check(u, dmg, protect) {
    for (const [k, v] of Object.entries({ dmgDealtMul: 1 + dmg, physTakenMul: 1 - protect, artsTakenMul: 1 - protect }))
      assert.ok(Math.abs(u.s[k] - v) < 1e-6, k + ' ' + u.s[k] + ' vs ' + v);
  }
  const gains = () =>
    h
      .eventsOf('fx')
      .filter((e) => e[1] === 'littleGiantsGain')
      .map((e) => e[4].id);
  assert.deepEqual(gains(), [target.id]);
  check(a, 0, 0);
  check(target, 0.2, 0.15);
  check(diagonal, 0, 0);
  const state = b.getPlayer('p1').bonds[id];
  state.tier = 2;
  state.layers = 30;
  h.step();
  check(target, 0.32, 0.18);
  check(diagonal, 0.32, 0.18);
  check(h.unit(5), 0, 0);
  b.applyStrongest(target, 'protect', {
    duration: 0.3,
    value: 0.4,
    mods: (v) => ({ physTakenMul: 1 - v, artsTakenMul: 1 - v }),
  });
  h.step();
  check(target, 0.32, 0.4);
  h.run(0.5);
  check(target, 0.32, 0.18);
  state.layers = 400;
  h.step();
  check(target, 1.8, 0.5);
  assert.deepEqual(gains(), [target.id, diagonal.id]);
  b.kill(a);
  b.kill(other);
  h.run(0.3);
  check(target, 0, 0);
  assert.deepEqual(b.errors, []);
});

function guildRoom(t, band) {
  const set = composed(t, ['hsr-topaz', 'hsr-pearl'], true);
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: band ?? h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const add = (suffix, where = 'hand') => {
    const id = rosterChess(set.data, suffix);
    return give(h.m, ps, id, where, where === 'board' ? legalTileFor(h.m, ps, id) : null);
  };
  return { set, h, ps, add };
}

const GUILD = 'bond_x_currency_protocol_ten_thousand_stars';

test('Thousand Stars Guild counts distinct Bench members and rolls on paid and free manual refreshes', (t) => {
  const { set, h, ps, add } = guildRoom(t);
  const bond = set.data.bonds[GUILD];
  assert.deepEqual(bond.thresholds, [2, 3, 5]);
  assert.equal(bond.countMode, 'BOARD_AND_DECK');
  const files = contentSetFiles(set);
  for (const lang of ['zh', 'en', 'ja', 'ko', 'zh-TW']) {
    const record = lang === 'zh' ? bond : JSON.parse(files.get('i18n/' + lang + '.json').body).files.bonds[GUILD];
    assert.match(record.desc, /\n<2[^>]*>.*20%.*0\.4.*\n<3[^>]*>.*1.*\n<5[^>]*>.*4%.*0\.1.*50%/);
    if (lang === 'en') assert.match(record.desc, /\n<2 Members> .*\n<3 Members> .*\n<5 Members> /);
    assert.equal(richTextPlain(fillShowTags(record.desc, [])), record.desc);
    assert.match(formatBondEffect({ ...bond, ...record }, 50), /40\.0%[^]*9\.0%/);
    assert.match(formatBondEffect({ ...bond, ...record }, 999), /100\.0%/);
  }

  add('048_a');
  add('048_b', 'board');
  assert.equal(ps.bonds[GUILD].count, 1);
  const roll = (value) => {
    const original = h.m.rngMeta;
    let calls = 0;
    h.m.rngMeta = () => {
      calls++;
      return value;
    };
    try {
      h.m.dispatch(ps, 'onRefresh', { slots: ps.shop.slots, price: 1, free: false });
    } finally {
      h.m.rngMeta = original;
    }
    return calls;
  };
  assert.equal(roll(0), 0);
  const pearl = add('060_a');
  assert.equal(ps.bonds[GUILD].tier, 1);
  assert.equal(ps.privateView().bonds.find((b) => b.bondId === GUILD).countsHand, true);
  assert.equal(roll(0.2), 1);
  assert.equal(ps.shop.freeRefreshes, 0);
  assert.equal(roll(0.199), 1);
  assert.equal(ps.shop.freeRefreshes, 1);
  ps.addLayers(GUILD, 50);
  assert.equal(roll(0.399), 1);
  assert.equal(roll(0.4), 1);
  assert.equal(ps.shop.freeRefreshes, 2);
  ps.addLayers(GUILD, 150);
  ps.rollShop({ keepFrozen: false });
  assert.equal(ps.shop.freeRefreshes, 2, 'automatic rolls do not qualify');
  assert.ok(ps.refresh().ok);
  assert.equal(ps.shop.freeRefreshes, 2, 'spend a free charge and regain one');
  ps.shop.freeRefreshes = 0;
  ps.funds = 0;
  assert.equal(ps.refresh().error, 'NO_FUNDS');
  assert.equal(ps.shop.freeRefreshes, 0);
  ps.funds = ps.gd.refreshPrice;
  assert.ok(ps.refresh().ok);
  assert.equal(ps.funds, 0);
  assert.equal(ps.shop.freeRefreshes, 1);
  assert.ok(ps.sell(pearl.uid).ok);
  assert.equal(ps.bonds[GUILD].active, false);
  assert.ok(ps.refresh().ok);
  assert.equal(ps.shop.freeRefreshes, 0);
  assert.deepEqual(h.logs.error, []);
});

test('Thousand Stars Guild grants one refresh per character merge or promotion, never for an item or shop level', (t) => {
  const { ps, h, add } = guildRoom(t);
  const topaz = add('048_a');
  assert.ok(ps.promote(topaz));
  assert.equal(ps.shop.freeRefreshes, 0);
  add('060_a');
  assert.equal(ps.bonds[GUILD].tier, 1);
  assert.ok(ps.promote(add('010_a', 'board')));
  assert.equal(ps.shop.freeRefreshes, 0, 'two members are not enough');
  add('005_b');
  assert.equal(ps.bonds[GUILD].tier, 2);
  h.m.dispatch(ps, 'onMerge', { kind: 'item' });
  h.m.dispatch(ps, 'onLevelUp', { level: 2 });
  assert.equal(ps.shop.freeRefreshes, 0);
  const outsider = add('002_a', 'board');
  assert.ok(ps.promote(outsider));
  assert.equal(ps.promote(outsider), false);
  assert.equal(ps.shop.freeRefreshes, 1);
  const id = 'chess_x_hsr_jade_one_a';
  const need = ps.gd.mergeCount(id);
  for (let i = 0; i < need; i++) assert.ok(ps.acquireChess(id));
  assert.equal(ps.stats.merges, 1);
  assert.equal(ps.shop.freeRefreshes, 2);
  assert.deepEqual(h.logs.error, []);
});

test('Thousand Stars Guild checks the post-recompute three-member tier consistently for merges and promotions', (t) => {
  // 1. Merge reaches the tier by freeing a regular Bench slot for an overflow Guild member.
  {
    const { ps, h, add } = guildRoom(t);
    ps.bondCountBonus = { [GUILD]: 1 }; // one virtual member
    add('048_a'); // Guild #1 on regular Bench
    const mergeId = 'chess_x_hsr_clara_one_a';
    const need = ps.gd.mergeCount(mergeId);
    for (let i = 0; i < need - 1; i++) add('002_a');
    while (ps.hand.includes(null)) add('010_a');
    const pearl = ps.newPiece('chess', 'chess_x_hsr_pearl_one_a');
    assert.equal(ps.stow(pearl), 'temp');
    ps.recompute();
    assert.equal(ps.bonds[GUILD].tier, 1);
    assert.ok(ps.acquireChess(mergeId));
    assert.ok(ps.hand.includes(pearl), 'freed Bench slot pulls the Guild member out of temp overflow');
    assert.equal(ps.bonds[GUILD].tier, 2);
    assert.equal(ps.shop.freeRefreshes, 1);
    assert.deepEqual(h.logs.error, []);
  }

  // 2. Merge dereaches the tier when the merged Guild Elite overflows to temp.
  {
    const { ps, h, add } = guildRoom(t);
    ps.bondCountBonus = { [GUILD]: 1 }; // one virtual member
    add('048_a'); // Guild #1 on regular Bench
    const pearlId = 'chess_x_hsr_pearl_one_a';
    const tile = legalTileFor(h.m, ps, pearlId);
    give(h.m, ps, pearlId, 'board', tile); // Guild #2 on board
    while (ps.hand.includes(null)) add('010_a');
    const extraCopies = ps.gd.mergeCount(pearlId) - 2;
    for (let i = 0; i < extraCopies; i++) assert.equal(ps.stow(ps.newPiece('chess', pearlId)), 'temp');
    ps.recompute();
    assert.equal(ps.bonds[GUILD].tier, 2);
    // Block the consumed board tile so the resulting Elite overflows into temp instead of staying on the board.
    ps.commandMarks.push({ id: 'chest', enemyId: 'enemy_9038_achest', row: tile[0], col: tile[1], round: h.m.round });
    assert.ok(ps.acquireChess(pearlId));
    assert.equal(ps.bonds[GUILD].tier, 1);
    assert.equal(ps.shop.freeRefreshes, 0);
    assert.deepEqual(h.logs.error, []);
  }

  // 3. Promotion reaches the tier after recompute pulls an overflow Guild member into regular Bench.
  {
    const { ps, h, add } = guildRoom(t);
    ps.bondCountBonus = { [GUILD]: 1 }; // one virtual member
    add('048_a', 'board');
    const outsider = add('010_a', 'board');
    while (ps.hand.includes(null)) add('002_a');
    const pearl = ps.newPiece('chess', 'chess_x_hsr_pearl_one_a');
    assert.equal(ps.stow(pearl), 'temp');
    ps.recompute();
    assert.equal(ps.bonds[GUILD].tier, 1);
    ps.hand[0] = null;
    assert.ok(ps.promote(outsider));
    assert.ok(ps.hand.includes(pearl));
    assert.equal(ps.bonds[GUILD].tier, 2);
    assert.equal(ps.shop.freeRefreshes, 1);
    assert.deepEqual(h.logs.error, []);
  }

  // 4. Promotion dereaches the tier when recompute evicts a Guild member into full-Bench temp overflow.
  {
    const { ps, h, add } = guildRoom(t);
    ps.bondCountBonus = { [GUILD]: 1 }; // one virtual member
    add('048_a', 'board');
    const pearlId = 'chess_x_hsr_pearl_one_a';
    const tile = legalTileFor(h.m, ps, pearlId);
    give(h.m, ps, pearlId, 'board', tile);
    const outsider = add('010_a', 'board');
    while (ps.hand.includes(null)) add('002_a');
    ps.recompute();
    assert.equal(ps.bonds[GUILD].tier, 2);
    ps.commandMarks.push({ id: 'chest', enemyId: 'enemy_9038_achest', row: tile[0], col: tile[1], round: h.m.round });
    ps._legalityStale = true;
    assert.ok(ps.promote(outsider));
    assert.equal(ps.bonds[GUILD].tier, 1);
    assert.equal(ps.shop.freeRefreshes, 0);
    assert.deepEqual(h.logs.error, []);
  }
});

test('Thousand Stars Guild keeps each owner’s initial Elite bonus through defeat, withdrawal and redeployment', (t) => {
  const { set, ps, add } = guildRoom(t);
  const guildBonuses = (input) => {
    const { b } = makeBattle({ data: new DataSource(set.data), players: [input] });
    b.start();
    return b.allyUnits.filter((u) => u.findBuff(GUILD)).length;
  };
  add('048_b', 'board');
  add('010_b', 'board');
  add('060_a', 'board');
  const two = ps.battleInput();
  add('005_b');
  ps.bondCountBonus = { [GUILD]: 1 };
  ps.recompute();
  assert.equal(ps.bonds[GUILD].tier, 2);
  assert.equal(guildBonuses(ps.battleInput()), 0, 'four members give no stats');
  ps.bondCountBonus = { [GUILD]: 2 };
  ps.recompute();
  ps.addLayers(GUILD, 10);
  const three = ps.battleInput();
  const run = (input) => {
    const helper = {
      playerId: 'helper',
      seat: 1,
      colOffset: 8,
      units: [{ uid: 100, chessId: 'chess_x_hsr_topaz_one_b', row: 10, col: 4 }],
      bonds: { [GUILD]: { active: true, tier: 3, count: 5, layers: 20 } },
    };
    const { b } = makeBattle({ kind: 'unite', data: new DataSource(set.data), players: [input, helper] });
    b.start();
    assert.deepEqual(b.errors, []);
    const find = (id) => b.allyUnits.find((u) => u.ownerId === ps.playerId && u.def.id.endsWith(id));
    return {
      b,
      guild: find('topaz_one_b'),
      other: find('pom_pom_king_one_b'),
      normal: find('pearl_one_a'),
      helper: b.getPlayer('helper').units[0],
    };
  };
  const before = run(two);
  const { b, guild, other, normal, helper } = run(three);
  const check = (unit, ref, extra) => {
    // The two Elites also activate 绝技. Guild ATK adds to that percentage.
    const atk = ref.base.atk * (ref.cultMul?.atk ?? 1);
    assert.ok(Math.abs(unit.atk - ref.atk - atk * extra) < 1e-6);
    assert.ok(Math.abs(unit.maxHp - ref.maxHp * (1 + extra)) < 1e-6);
  };
  check(guild, before.guild, 0.15);
  check(other, before.other, 0.1);
  check(normal, before.normal, 0);
  assert.ok(Math.abs(helper.findBuff(GUILD).mods.atkPct - 0.06 * 1.5) < 1e-9);
  guild.hp = guild.s.maxHp / 2;
  for (const action of ['kill', 'retreat']) {
    b[action](other);
    check(guild, before.guild, 0.15);
    assert.ok(Math.abs(guild.hpRatio - 0.5) < 1e-6);
    assert.ok(b.redeploy(other));
    check(guild, before.guild, 0.15);
    check(other, before.other, 0.1);
    assert.ok(Math.abs(guild.hpRatio - 0.5) < 1e-6);
  }
  assert.deepEqual(b.errors, []);
});

test('Thousand Stars Guild counts an Elite command reserve once and buffs it only on entry', (t) => {
  const { set, ps, add } = guildRoom(t, 'band_breakaway');
  const marked = add('048_b', 'board');
  const other = add('010_b', 'board');
  add('060_a', 'board');
  const bench = add('005_b');
  ps.bondCountBonus = { [GUILD]: 2 };
  ps.recompute();
  ps.addLayers(GUILD, 10);
  ps.commandMarks = [{ id: 1, tag: 'eff_band22', uid: marked.uid, round: ps.m.round }];
  const h = makeBattle({ data: new DataSource(set.data), players: [ps.battleInput()] });
  const { b } = h;
  b.start();
  const guild = h.unit(marked.uid);
  const ally = h.unit(other.uid);
  const reserve = h.unit(bench.uid);
  assert.equal(reserve.commandReserveFor, guild.uid);
  assert.equal(reserve.deployed, false);
  assert.equal(reserve.findBuff(GUILD), null);
  const check = (unit, bonus) => {
    const { atkPct, hpPct } = unit.findBuff(GUILD).mods;
    assert.ok(Math.abs(atkPct - bonus) < 1e-6);
    assert.ok(Math.abs(hpPct - bonus) < 1e-6);
  };
  check(guild, 0.225);
  check(ally, 0.15);
  b.dealDamage({ source: null, target: guild, amount: 10, type: 'true' });
  assert.ok(guild.removed && reserve.deployed);
  check(reserve, 0.225);
  check(ally, 0.15);
  b.kill(reserve);
  check(ally, 0.15);
  assert.ok(b.redeploy(reserve));
  check(reserve, 0.225);
  check(ally, 0.15);
  assert.deepEqual(b.errors, []);
});

function hunterRoom(t, mode = 'solo', clientCombat = false) {
  const { data, rules } = composed(t, HUNTER_PLUGINS);
  setGameData(data);
  t.after(() => setGameData(null));
  const h = makeMatch({
    registry: createRegistry(),
    clientCombat,
    headlessSliceMs: 8, // Attach deterministic kill/leak hooks before the first server slice.
    data,
    rules,
    mode,
    modeId: officialModeId(data.config, mode, 'NORMAL'),
    humans: mode === 'solo' ? 1 : 2,
    test: true,
  }).start();
  const m = h.m;
  t.after(() => m.dispose());
  h.toPrep(1, { band: m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const deploy = (id) => {
    const chess = rosterChess(data, id);
    return give(m, ps, chess, 'board', legalTileFor(m, ps, chess));
  };
  const tickets = () => [...ps.hand, ...ps.temp].filter((p) => isHunterTicket(p?.id));
  const equip = (item, target) => m.handle(ps.playerId, { t: 'g.equip', itemUid: item.uid, targetUid: target.uid });
  const pick = (choice, idx) => m.handle(ps.playerId, { t: 'g.choice', choiceId: choice.id, idx });
  return { m, ps, h, data, deploy, tickets, equip, pick };
}

test('Stellaron Hunters count distinct deployed members and grant consumables only at prep start', (t) => {
  const { m, ps, data, deploy, tickets, equip, pick } = hunterRoom(t);
  const carrier = deploy('012_a');
  deploy('012_b');
  give(m, ps, rosterChess(data, '001_a'));
  m.enterPrep();
  assert.equal(ps.bonds[HUNTERS].count, 1);
  assert.equal(tickets().length, 0);
  deploy('040_a');
  assert.equal(tickets().length, 0);
  m.enterPrep();
  assert.deepEqual(
    tickets()
      .map((p) => p.id)
      .sort(),
    [BOUNTY],
  );
  ps.recompute();
  assert.equal(tickets().length, 1);
  deploy('033_a');
  const chance = m.rngMeta.chance;
  m.rngMeta.chance = () => true;
  m.enterPrep();
  m.rngMeta.chance = chance;
  assert.deepEqual(
    tickets()
      .map((p) => p.id)
      .sort(),
    [BOUNTY, BOUNTY, SPECIAL_BOUNTY],
  );
  const [first, other] = tickets().filter((item) => item.id === BOUNTY);
  assert.equal(equip(first, carrier).ok, true);
  assert.equal(ps.find(first.uid), null);
  assert.equal(carrier.items.length, 0);
  const priv = ps.privateView();
  const choice = priv.personalChoice;
  assert.equal(priv.canReady, false);
  const sp = normalizePersonalChoice({ phase: 'PREP', round: m.round }, priv, ps.playerId);
  assert.equal(sp.name, '悬赏');
  assert.equal(shopBlockReason('ready', { priv, editable: true }), '请先完成悬赏选择');
  assert.equal(new Set(choice.cards.map((c) => c.enemyKey)).size, 3);
  assert.ok(choice.cards.every((c) => c.coin > 0 && m.gd.enemy(c.enemyKey).rank !== 'BOSS'));
  assert.ok(!equip(other, carrier).ok);
  assert.ok(ps.find(other.uid));
  assert.ok(!pick(choice, 3).ok);
  assert.equal(pick(choice, 1).ok, true);
  assert.ok(!pick(choice, 1).ok);
  assert.equal(ps.bounties.length, 1);
  const b = m._normalBattle(ps);
  const target = spawnBounty(b);
  assert.equal(target.defId, choice.cards[1].enemyKey);
  b.kill(target, b.allyUnits[0]);
  b.forceEnd();
  assert.equal(b.result().perPlayer.p_0.coins, choice.cards[1].coin);
  assert.deepEqual(b.errors, []);
  ps.board.clear();
  ps.recompute();
  m.enterPrep();
  assert.deepEqual(
    tickets()
      .map((p) => p.id)
      .sort(),
    [BOUNTY, SPECIAL_BOUNTY],
  );
});

function spawnBounty(b) {
  b.start();
  for (let i = 0; i < 900 && !b.finished; i++) {
    b.step();
    const target = b.enemies.find((e) => e.alive && e.mods?.bountyId);
    if (target) return target;
  }
  assert.fail('no scheduled bounty appeared');
}

function takeSpecial(room, carrier, reward) {
  const { ps, m, equip, pick } = room;
  const item = ps.acquireItem(SPECIAL_BOUNTY);
  assert.equal(equip(item, carrier).ok, true);
  const priv = ps.privateView();
  const choice = priv.personalChoice;
  assert.equal(normalizePersonalChoice({ phase: 'PREP', round: m.round }, priv, ps.playerId).name, '特殊悬赏');
  assert.equal(new Set(choice.cards.map((c) => c.enemyKey)).size, 3);
  assert.ok(choice.cards.every((c) => c.coin === 0 && m.gd.enemy(c.enemyKey).rank === 'BOSS'));
  assert.deepEqual(new Set(choice.cards.map((c) => c.id)), new Set(HUNT_REWARDS));
  assert.equal(
    pick(
      choice,
      choice.cards.findIndex((c) => c.id === reward),
    ).ok,
    true,
  );
}

test('Stellaron Hunters settle actual special kills once and keep stats after deactivation', (t) => {
  const room = hunterRoom(t);
  const { m, ps, deploy } = room;
  const carrier = deploy('040_a');
  const before = m._normalBattle(ps);
  before.start();
  const { atk, def } = before.allyUnits[0].s;
  for (const reward of [...HUNT_REWARDS, HUNT_REWARDS[1]]) takeSpecial(room, carrier, reward);
  const b = m._normalBattle(ps);
  b.start();
  let killed = 0;
  for (let i = 0; i < 900 && !b.finished && killed < 4; i++) {
    b.step();
    for (const e of b.enemies)
      if (e.alive && e.mods?.hunterReward) {
        b.kill(e, b.allyUnits[0]);
        killed++;
      }
  }
  b.forceEnd();
  const result = b.result().perPlayer.p_0;
  assert.equal(result.hunterBounties?.length, 4);
  assert.equal(result.coins, 0);
  assert.deepEqual(b.errors, []);
  m.lastResults.set(ps.playerId, result);
  m.settle(null, null);
  assert.equal(ps.bounties.length, 0);
  assert.equal([...ps.hand, ...ps.temp].filter((p) => p?.kind === 'item' && m.gd.item(p.id).tier === 2).length, 1);
  assert.equal(ps.effects.filter((e) => e.key?.includes('protocol_hunt')).length, 3);
  const after = m._normalBattle(ps);
  after.start();
  const stats = after.allyUnits[0].s;
  assert.ok(Math.abs(stats.atk - atk * 1.1) < 1e-6, JSON.stringify([stats.atk, atk]));
  assert.ok(Math.abs(stats.def - def * 1.05) < 1e-6, JSON.stringify([stats.def, def]));
  assert.deepEqual(after.errors, []);
});

test('Stellaron Hunters pay only the owner when a leaked target is killed in joint defense', (t) => {
  const room = hunterRoom(t, 'coop');
  const { m, ps, h, deploy } = room;
  takeSpecial(room, deploy('040_a'), HUNT_REWARDS[1]);
  const b = m._normalBattle(ps);
  const target = spawnBounty(b);
  b.leak(target);
  b.forceEnd();
  const result = b.result().perPlayer.p_0;
  assert.equal(result.hunterBounties, undefined);
  m.lastResults.set('p_0', result);
  m.lastResults.set('p_1', { perfect: true, leaked: [], unitsEnd: [] });
  const plan = planUnite(m, m.lastResults);
  const joint = m.newBattle(m._uniteOpts(plan, 60));
  const escaped = spawnBounty(joint);
  joint.kill(escaped);
  joint.forceEnd();
  assert.deepEqual(joint.errors, []);
  m.settle(plan, joint.result());
  assert.equal(ps.effects.filter((e) => e.key?.includes('protocol_hunt')).length, 1);
  assert.equal(h.ps('p_1').effects.filter((e) => e.key?.includes('protocol_hunt')).length, 0);
});

test('Stellaron Hunters in client combat settle equipment and stats once from server kills', (t) => {
  const room = hunterRoom(t, 'solo', true);
  const { m, ps, h, deploy } = room;
  const carrier = deploy('012_a');
  for (const reward of HUNT_REWARDS) takeSpecial(room, carrier, reward);
  m.startCombat();
  const [field] = m.fields;
  assert.equal(field.mode, 'server');
  assert.equal(h.lastTo(ps.playerId, 'b.start').authoritative, false);
  field.battle.on('enemySpawn', ({ enemy }) => field.battle.kill(enemy));
  h.runToPhase('SETTLE');
  assert.equal(field.resultSource, 'server');
  assert.equal(
    validateClientResult(field.spec, field.result, { gd: m.gd }).reason,
    'special bounties require server authority',
  );
  assert.equal(ps.bounties.length, 0);
  assert.equal([...ps.hand, ...ps.temp].filter((p) => p?.kind === 'item' && m.gd.item(p.id).tier === 2).length, 1);
  for (const id of HUNT_REWARDS.slice(1))
    assert.equal(ps.effects.filter((e) => e.key === 'choice:' + id + '_buff').length, 1);
  assert.deepEqual(h.logs.error, []);
});

test('Stellaron Hunters in client combat pay only the ticket owner after a joint-defense kill', (t) => {
  const room = hunterRoom(t, 'coop', true);
  const { m, ps, h, deploy } = room;
  const carrier = deploy('012_a');
  const [, atk, def] = HUNT_REWARDS;
  takeSpecial(room, carrier, atk);
  takeSpecial(room, carrier, def);
  const helper = h.ps('p_1');
  give(m, helper, carrier.id, 'board', legalTileFor(m, helper, carrier.id));
  const regular = m.data.choices.cards.bounty.find((c) => c.payout === 'kill' && c.coin > 0 && m.gd.enemy(c.enemyKey));
  m.addBounty(helper, regular);
  m.startCombat();
  const [own, other] = m.fields;
  assert.equal(own.mode, 'server');
  assert.equal(other.mode, 'client');
  assert.ok(other.spec.spawns.some((s) => s.tag === 'bounty'));
  own.battle.on('enemySpawn', ({ enemy }) => {
    if (enemy.mods?.hunterReward) own.battle.leak(enemy);
    else own.battle.kill(enemy);
  });
  const client = h.clients.get(helper.playerId);
  assert.ok(h.run(() => client.battles.has(other.battleId)));
  const { battle } = client.battles.get(other.battleId);
  battle.on('enemySpawn', ({ enemy }) => battle.kill(enemy));
  h.runToPhase('UNITE');
  assert.equal(other.resultSource, 'client');
  assert.equal(m.lastResults.get(ps.playerId).hunterBounties, undefined);
  const [joint] = m.fields;
  assert.equal(joint.mode, 'server');
  assert.equal(h.lastTo(helper.playerId, 'b.start').authoritative, false);
  joint.battle.on('enemySpawn', ({ enemy }) => {
    if (enemy.mods?.hunterReward === def) joint.battle.leak(enemy);
    else joint.battle.kill(enemy, joint.battle.allyUnits[0]);
  });
  h.runToPhase('SETTLE');
  assert.equal(joint.resultSource, 'server');
  assert.equal(joint.result.hunterBounties.length, 1);
  assert.equal(ps.bounties.length, 0);
  assert.deepEqual(
    ps.effects.filter((e) => e.key?.includes('protocol_hunt')).map((e) => e.key),
    ['choice:' + atk + '_buff'],
  );
  assert.equal(helper.effects.filter((e) => e.key?.includes('protocol_hunt')).length, 0);
  assert.deepEqual(h.logs.error, []);
});

test('Stellaron Hunters show the five design members, ticket descriptions and special rewards in each locale', async (t) => {
  const set = composed(t, HUNTER_PLUGINS, true);
  const { bonds, items, effects, chess } = set.data;
  const members = Object.values(chess).filter((c) => c.visible && !c.isGolden && c.bonds.includes(HUNTERS));
  assert.deepEqual(new Set(members.map((c) => c.name)), new Set(['流萤', '银狼LV.999', '千冶•刃', '刃', '卡芙卡']));
  assert.ok(!bonds.bond_x_currency_roster_test_stellaron_hunters);
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds, items, effects },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')),
  });
  for (const [lang, name, ticket] of [
    ['zh', '星核猎手', '特殊悬赏'],
    ['en', 'Stellaron Hunters', 'Special Bounty'],
    ['ja', '星核ハンター', '特別懸賞'],
    ['ko', '스텔라론 헌터', '특별 현상 수배'],
    ['zh-TW', '星核獵手', '特殊懸賞'],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[HUNTERS];
    assert.equal(bond.name, name);
    const display = fillShowTags(bond.desc, []);
    assert.equal(richTextPlain(display), bond.desc);
    assert.equal(parseRichText(display).filter((s) => s.br).length, 2);
    assert.equal(store.get('items')[SPECIAL_BOUNTY].name, ticket);
    for (const id of HUNT_REWARDS) {
      const effect = store.get('effects')[id];
      assert.equal(effect.name, ticket);
      assert.match(effect.descRaw, /Ⅱ|II|5%/);
    }
  }
});

test('Girls Band only activates at one and four and raises lower active layers in the battle copy', (t) => {
  const set = composed(t, ['hsr-sparxie', 'hsr-robin', 'hsr-rappa', 'hsr-serval']),
    id = 'bond_x_currency_protocol_girls_band';
  const members = Object.values(set.data.chess).filter((c) => !c.isGolden && c.bonds?.includes(id));
  assert.deepEqual(members.map((c) => c.name).sort(), ['火花', '知更鸟', '乱破', '希露瓦'].sort());
  for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
    const card = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'plugins/currency-protocol/i18n/' + lang + '.json'), 'utf8'),
    ).files.bonds[id];
    if (lang === 'en') assert.equal(card.name, 'Girls Band');
    assert.equal(richTextPlain(card.descRaw), card.desc);
    assert.equal(card.effectDesc, undefined);
    assert.equal(card.effectDescRaw, undefined);
  }
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const deploy = (id) => {
    const chess = rosterChess(set.data, id);
    const tile = legalTileFor(h.m, ps, chess);
    give(h.m, ps, chess, 'board', tile);
    return tile.join(',');
  };

  ps.layers[id] = 30;
  deploy('059_a');
  assert.equal(ps.bonds[id].tier, 1);
  const copy = deploy('059_b');
  assert.equal(ps.bonds[id].tier, 1);
  ps.board.delete(copy);
  deploy('039_a');
  assert.equal(ps.bonds[id].active, false);
  deploy('028_a');
  assert.equal(ps.bonds[id].active, false);
  deploy('011_a');
  assert.equal(ps.bonds[id].tier, 2);
  const extra = (layers, active = true) => ({ layers, active, tier: active ? 1 : 0, count: active ? 2 : 1 });
  Object.assign(ps.bonds, { weak: extra(7), high: extra(45), off: extra(3, false), soloShip: extra(0) });
  assert.equal(set.data.bonds.soloShip.noStack, true);
  assert.equal(set.data.bonds[id].effectDesc, undefined);
  const input = ps.battleInput();
  const fight = makeBattle({ data: new DataSource(set.data), bonds: input.bonds, autoFinish: false });
  fight.step();
  const live = fight.b.getPlayer('p1').bonds;
  assert.equal(live.weak.layers, 30);
  assert.equal(live.high.layers, 45);
  assert.equal(live.off.layers, 3);
  assert.equal(live.soloShip.layers, 0);
  assert.ok(!fight.b.ensemble.p1.includes('soloShip'));
  assert.equal(input.bonds.weak.layers, 7);
  fight.b.addLayers('p1', 'weak', 1);
  assert.equal(live.weak.layers, 31);
  assert.deepEqual({ ...fight.result().perPlayer.p1.layerGains }, { weak: 1 });
  assert.equal(ps.bonds.weak.layers, 7);
  assert.equal(ps.layers[id], 30);
});
test('Girls Band solo grants two layers once at prep start and uses match RNG for ties', (t) => {
  const set = composed(t, ['hsr-sparxie']),
    id = 'bond_x_currency_protocol_girls_band';
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const deploy = (id) => {
    const chess = rosterChess(set.data, id);
    const tile = legalTileFor(h.m, ps, chess);
    give(h.m, ps, chess, 'board', tile);
    return tile.join(',');
  };

  deploy('059_a');
  const before = ps.layers[id] ?? 0;
  h.m.enterPrep();
  assert.equal(ps.layers[id], before + 2);
  assert.ok(
    h.sent.some(
      ([pid, msg]) => pid === 'p_0' && msg.t === 'm.layer' && msg.girlsBand && msg.bondId === id && msg.add === 2,
    ),
  );
  ps.recompute();
  assert.equal(ps.layers[id], before + 2);
  const { bonds } = ps;
  const other = Object.keys(bonds).find((k) => k !== id && !ps.gd.bond(k)?.noStack);
  bonds.soloShip = { active: true, count: 2, tier: 1, layers: bonds[id].layers + 1 };
  const noStackBefore = ps.layers.soloShip ?? 0;
  const random = h.m.rngMeta;
  const realPick = random.pick.bind(random);
  let draws = 0;
  random.pick = (list) => {
    draws++;
    assert.deepEqual(new Set(list), new Set([id, other]));
    return other;
  };
  bonds[other] = { active: true, count: 2, tier: 1, layers: bonds[id].layers };
  const n = ps.layers[other] ?? 0;
  applyGirlsBandSolo(ps);
  random.pick = realPick;
  assert.equal(draws, 1);
  assert.equal(ps.layers[other], n + 2);
  assert.equal(ps.layers.soloShip ?? 0, noStackBefore);
});

test('Galactic Voyager grants active bonds once and repeats eligible prep-end traits across factions', (t) => {
  const set = composed(
    t,
    [
      'hsr-boothill',
      'hsr-fugue',
      'hsr-aventurine',
      'hsr-natasha',
      'hsr-the-herta',
      'hsr-luocha',
      'hsr-rappa',
      'hsr-march-test',
    ],
    true,
  );
  const id = 'bond_x_currency_protocol_stellar_travelers';
  const br = 'bond_x_currency_protocol_break';
  const guard = 'bond_x_currency_protocol_guard';
  const aoe = 'bond_x_currency_protocol_area_attack';
  const members = Object.values(set.data.chess).filter((c) => !c.isGolden && c.bonds?.includes(id));
  assert.deepEqual(
    members.map((c) => c.name).sort(),
    ['娜塔莎', '砂金', '大黑塔', '罗刹', '忘归人', '波提欧', ...['克拉拉'].map(shown)].sort(),
  );
  const files = contentSetFiles(set);
  for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
    const bond = JSON.parse(files.get('i18n/' + lang + '.json').body.toString('utf8')).files.bonds[id];
    assert.ok(bond.desc.includes('2') && bond.desc.includes('3'));
    if (lang === 'en') assert.equal(bond.name, 'Galactic Voyager');
  }
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const deploy = (suffix) => {
    const chess = rosterChess(set.data, suffix);
    const tile = legalTileFor(h.m, ps, chess);
    give(h.m, ps, chess, 'board', tile);
    return tile.join(',');
  };
  const gains = () => {
    const counts = () => [id, br, guard, aoe].map((key) => ps.layers[key] ?? 0);
    const before = counts();
    h.m.dispatch(ps, 'onPrepEnd', { round: h.m.round });
    return counts().map((n, i) => n - before[i]);
  };
  deploy('053_a'); // Fugue
  assert.deepEqual(gains(), [0, 0, 0, 0]);
  deploy('055_a'); // Boothill
  deploy('028_a'); // Rappa: the third Break member, without a prep-end trait
  deploy('007_a'); // Phainon: the second Guard member, without a prep-end trait
  deploy('052_a'); // March 7th has a prep-end trait, but is not a Voyager.
  assert.equal(ps.bonds[id].tier, 1);
  assert.deepEqual(gains(), [2, 2, 3, 0]);
  const tile = deploy('002_a'); // Clara
  assert.equal(ps.bonds[id].tier, 2);
  assert.deepEqual(gains(), [4, 2, 4, 0]);
  ps.layers[guard] = 998;
  ps.recompute();
  assert.deepEqual(gains(), [4, 2, 1, 0]);
  ps.board.delete(tile);
  ps.recompute();
  assert.deepEqual(gains(), [2, 2, 0, 0]);
  deploy('002_a');
  ps.layers[guard] = 998;
  ps.recompute();
  const expected = Object.fromEntries(
    Object.entries(ps.bonds)
      .filter(([, b]) => b.active)
      .map(([key]) => [key, key === guard ? 1 : 2]),
  );
  h.m.endPrep();
  const cues = h.sent.filter(([, msg]) => msg.t === 'm.voyager');
  assert.equal(cues.length, 1);
  const [[recipient, cue]] = cues;
  assert.equal(recipient, ps.playerId);
  assert.equal(cue.playerId, ps.playerId);
  assert.deepEqual(Object.fromEntries(cue.gains.map((g) => [g.bondId, g.add])), expected);
  assert.deepEqual(
    cue.uids.sort(),
    [...ps.board.values()]
      .filter((p) => ['002_a', '052_a'].some((s) => p.id === rosterChess(set.data, s)))
      .map((p) => p.uid)
      .sort(),
  );
  assert.equal(cue.uids.length, 1, 'only Rappa retains a preparation-end trait');
});

const PHANTASMOON = 'bond_x_currency_protocol_phantasmoon_games';

function phantasmoonRoom(t, script) {
  const set = composed(
    t,
    ['hsr-sunday', 'hsr-evanescia', 'hsr-mortenax-blade', 'hsr-pearl', 'hsr-fugue', 'hsr-boothill'],
    true,
  );
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    fake: true,
    script,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const add = (suffix, where = 'hand') => {
    const id = rosterChess(set.data, suffix);
    return give(h.m, ps, id, where, where === 'board' ? legalTileFor(h.m, ps, id) : null);
  };
  return { set, h, ps, add };
}

test('Phantasmoon Games counts distinct characters on board and Bench for activation and preparation', (t) => {
  const { set, h, ps, add } = phantasmoonRoom(t);
  const card = set.data.bonds[PHANTASMOON];
  assert.equal(card.countMode, 'BOARD_AND_DECK');
  assert.deepEqual(card.thresholds, [2, 3]);
  assert.match(card.desc, /备战席.*\n<每叠加10层>获得1点资金。.*\n<3人口>整备期开始时/);
  const files = contentSetFiles(set);
  for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
    const { desc } = JSON.parse(files.get('i18n/' + lang + '.json').body).files.bonds[PHANTASMOON];
    assert.match(desc, /\n<[^>]*10[^>]*>.*1.*\n<3[^>]*>.*1/);
    if (lang === 'en') assert.match(desc, /\n<Every 10 layers> Gain 1 Fund\..*\n<3 Members> /);
    assert.equal(richTextPlain(fillShowTags(desc, [])), desc);
  }
  const state = () => ps.bonds[PHANTASMOON];
  // Sunday adds layers at prep start, so he only stands on the temporary Bench here.
  add('045_a');
  add('045_b', 'board');
  assert.equal(state().count, 1);
  assert.equal(state().active, false);
  add('060_a');
  assert.equal(state().tier, 1);
  assert.equal(ps.privateView().bonds.find((b) => b.bondId === PHANTASMOON).countsHand, true);
  const start = () => h.m.dispatch(ps, 'onPrepStart', { round: h.m.round });
  start();
  assert.equal(state().layers, 0);
  ps.bondCountBonus[PHANTASMOON] = 1;
  ps.recompute();
  assert.equal(state().count, 3);
  assert.equal(state().tier, 2);
  assert.equal(state().layers, 0, 'activation during preparation does not grant layers');
  start();
  assert.equal(state().layers, 2, 'two actual members plus one virtual member activate tier 2 and grant 2 layers');
  delete ps.bondCountBonus[PHANTASMOON];
  ps.bondCountBonus.maniShip = 1;
  ps.recompute();
  assert.equal(state().harmony, 1);
  assert.equal(state().count, 3);
  assert.equal(state().tier, 2);
  start();
  assert.equal(state().layers, 4, 'two actual members plus Harmony activate tier 2 and grant 2 layers');
  delete ps.bondCountBonus.maniShip;
  ps.recompute();
  assert.equal(state().tier, 1);
  add('008_a');
  assert.equal(state().tier, 2);
  assert.equal(state().layers, 4, 'reaching tier 2 during preparation does not grant layers');
  ps.addLayers(PHANTASMOON, 3);
  const funds = ps.funds;
  start();
  assert.equal(state().layers, 10);
  assert.equal(ps.funds, funds + 1);
  ps.recompute();
  assert.equal(state().layers, 10);
  add('019_a');
  for (const slot of ps.hand) if (!slot) add('045_a');
  const sunday = ps.newPiece('chess', rosterChess(set.data, '041_a'));
  assert.equal(ps.stow(sunday), 'temp');
  ps.bondCountBonus[PHANTASMOON] = 1;
  ps.recompute();
  assert.equal(state().count, 5, 'four actual members plus one virtual member; temporary Bench excluded');
  start();
  assert.equal(
    state().layers,
    14,
    'four actual members on board and regular Bench grant 4 layers, excluding virtual bonuses and temporary Bench',
  );
  assert.deepEqual(h.logs.error, []);
});

test('Phantasmoon Games pays each permanent milestone once, including catch-up and the cap', (t) => {
  const { h, ps, add } = phantasmoonRoom(t);
  for (const slot of ps.hand) if (!slot) add('041_a');
  const pearl = ps.newPiece('chess', 'chess_x_hsr_pearl_one_a');
  assert.equal(ps.stow(pearl), 'temp');
  ps.recompute();
  assert.equal(ps.bonds[PHANTASMOON].active, false);
  const funds = ps.funds;
  ps.addLayers(PHANTASMOON, 29);
  assert.equal(ps.funds, funds);
  ps.hand[0] = null;
  ps.recompute();
  assert.equal(ps.hand[0], pearl);
  assert.equal(ps.bonds[PHANTASMOON].tier, 1, 'two distinct members entirely on the Bench');
  assert.equal(ps.funds, funds + 2);
  ps.addLayers(PHANTASMOON, 21);
  assert.equal(ps.funds, funds + 5);
  ps.hand[0] = null;
  ps.recompute();
  assert.equal(ps.bonds[PHANTASMOON].active, false);
  add('060_a');
  assert.equal(ps.funds, funds + 5);
  assert.equal(ps.addLayers(PHANTASMOON, 1000), 949);
  assert.equal(ps.addLayers(PHANTASMOON, 1), 0);
  assert.equal(ps.funds, funds + 99);
  assert.deepEqual(h.logs.error, []);
});

test('Phantasmoon Games keeps deadline and battle payouts through the next preparation', (t) => {
  const { ps, h, add } = phantasmoonRoom(t, () => ({ layerGains: { p_0: { [PHANTASMOON]: 10 } } }));
  add('041_a');
  add('008_a');
  add('060_a', 'board');
  // Two Galactic Voyagers give every active bond 2 layers at the deadline, which crosses 10.
  add('053_a', 'board');
  add('055_a', 'board');
  ps.addLayers(PHANTASMOON, 9);
  h.m.endPrep();
  assert.equal(ps.layers[PHANTASMOON], 11);
  assert.equal(ps.pendingFunds, 1);
  h.toPrep(2);
  assert.equal(ps.layers[PHANTASMOON], 24);
  assert.equal(ps.funds, h.m.gd.income(2) + 2);
  assert.equal(ps.pendingFunds, 0);
  assert.deepEqual(h.logs.error, []);
});

test('Phantasmoon Games pays the milestones that temporary layers reach, once each', (t) => {
  const BAND = 'bond_x_currency_protocol_girls_band';
  const { ps, h, add } = phantasmoonRoom(t);
  add('045_a', 'board');
  add('060_a', 'board');
  ps.addLayers(PHANTASMOON, 9);
  const start = (tier, layers, preview = false) => {
    const input = ps.battleInput();
    input.bonds[BAND] = { active: tier > 0, tier, count: tier === 2 ? 4 : tier, layers };
    h.m.dispatch(ps, 'onBattleStart', { input, kind: 'normal', round: h.m.round, ...(preview && { preview }) });
    return ps.pendingFunds;
  };
  assert.equal(start(2, 35, true), 0, 'a preview pays nothing');
  assert.equal(start(1, 35), 0, 'only the four-member Girls Band raises layers');
  assert.equal(start(2, 35), 3);
  assert.equal(start(2, 35), 3, 'the same milestones do not pay again');
  assert.equal(ps.layers[PHANTASMOON], 9);
  const funds = ps.funds;
  ps.addLayers(PHANTASMOON, 21);
  assert.equal(ps.funds, funds, 'nor when permanent layers reach them');
  ps.addLayers(PHANTASMOON, 10);
  assert.equal(ps.funds, funds + 1);
  assert.deepEqual(h.logs.error, []);
});
