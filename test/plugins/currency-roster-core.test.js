import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../../server/data.js';
import { contentSetFiles } from '../../server/plugins/contentSet.js';
import { GameData } from '../../server/match/gamedata.js';
import { computeBonds } from '../../server/match/bondsMeta.js';
import { makeMatch, DATA, give, legalTileFor } from '../match/harness.js';
import { officialModeId } from '../../shared/versions.js';
import { installOperatorTraits } from '../../public/js/battle/operatorTraits.js';
import { setGameData, tileKey } from '../../server/sim/content/support/index.js';
import { compactResult, resultDigest } from '../../server/sim/spec.js';
import { validateClientResult } from '../../server/match/fields.js';
import { canPlace, positionClass } from '../../server/match/board.js';
import { deploymentForAttack } from '../../shared/plugins/hsrCombat.js';
import { resolveProfile } from '../../server/sim/professions.js';
import { DataSource } from '../../server/sim/simdata.js';
import { reduceToughness } from '../../server/sim/content/hsr/break.js';
import { makeBattle, chessRec } from '../helpers/battleHarness.js';
import { resolveTestChessId, testChessOptionLabel, testChessOptions } from '../../public/js/ui/testContentIds.js';
import { formatBondEffect, parseRichText, richTextPlain } from '../../public/js/ui/richText.js';
import { fillShowTags } from '../../public/js/ui/showTags.js';
import { createDataStore } from '../../public/js/data.js';
import { motifs } from '../../public/js/render/quintet.js';
import { composed } from '../helpers/currencyRoster.js';

const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/currency-roster-test/roster.json'), 'utf8'));
const UNIMPLEMENTED = '[未实现]';
// The shop shows roster placeholders under this name.
const shown = (name) => name + UNIMPLEMENTED;

test('HSR attack kind takes precedence over legacy deployment metadata', () => {
  assert.equal(deploymentForAttack('ranged', 'MELEE'), 'RANGED');
  assert.equal(deploymentForAttack('heal', 'MELEE'), 'RANGED');
  assert.equal(deploymentForAttack('melee', 'RANGED'), 'MELEE');
  assert.equal(deploymentForAttack('none', 'MELEE'), 'MELEE');
});

test('generated roster files match the source without rewriting them', () => {
  assert.match(
    execFileSync(process.execPath, ['tools/build-currency-roster-test.mjs', '--check'], {
      cwd: ROOT,
      encoding: 'utf8',
    }),
    /Built 7 operators/,
  );
});

test('the design roster is the only visible shop roster in its test version', (t) => {
  const { data } = composed(t);
  const gd = new GameData(data);
  const visible = gd.visibleChess.map((id) => gd.chess(id));
  const consoleOptions = testChessOptions(data.chess);
  assert.equal(visible.length, 7);
  assert.equal(consoleOptions.length, 14);
  const source = new DataSource(data);
  for (const rec of Object.values(data.chess).filter((c) => c.charId?.startsWith('char_x_currency_roster_test_'))) {
    assert.ok(rec.name.endsWith(UNIMPLEMENTED), rec.name);
    const name = rec.name.slice(0, -UNIMPLEMENTED.length);
    const def = source.getChess(rec.chessId);
    const profile = resolveProfile(def);
    const groundOnly = name === '刻律德菈' || (def.attackKind === 'melee' && name !== '翡翠');
    const tiles = new Map([
      ['10,4', 'melee'],
      ['10,5', 'ranged'],
    ]);
    assert.equal(canPlace(tiles, positionClass(rec), 10, 4), true, rec.name);
    assert.equal(canPlace(tiles, positionClass(rec), 10, 5), !groundOnly, rec.name);
    assert.equal(profile.sub, null, rec.name);
    assert.ok(
      def.rangeGrid.some(([r, c]) => r === 0 && c === 0),
      rec.name,
    );
    assert.equal(profile.canHitFly, def.attackKind === 'ranged', rec.name);
    assert.equal(profile.priority, def.attackKind === 'ranged' ? 'fly' : null, rec.name);
    assert.equal(profile.maxTargets, name === '雪衣' ? 2 : 1, rec.name);
    assert.equal(profile.noAttack, false, rec.name);
    assert.equal(!!profile.noHeal, false, rec.name);
    assert.equal(profile.hitAllBlocked, false, rec.name);
    if (name === '刻律德菈') {
      assert.equal(def.position, 'MELEE');
      assert.equal(profile.attack, 'ranged');
    }
    if (name === '翡翠') {
      assert.equal(def.position, 'RANGED');
      assert.equal(profile.attack, 'melee');
    }
  }
  assert.equal(Object.values(data.chess).filter((c) => c.chessId?.startsWith('chess_char_') && c.visible).length, 0);
  assert.equal(new Set(roster.characters.map((c) => c.id)).size, roster.characters.length);
  const operators = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'plugins/currency-roster-test/data/operator.json'), 'utf8'),
  );
  const templateDescriptions = {
    1: '<休整期结束时>所属的已激活盟约层数+1。',
    2: '<获得时>所属的盟约层数+1。',
    3: '<释放技能时>所属的已激活盟约层数+1。',
  };
  const standalone = roster.characters.filter((c) => c.standalonePlugin);
  assert.equal(standalone.length, 53);
  for (const { id, standalonePlugin } of standalone)
    assert.ok(fs.existsSync(path.join(ROOT, 'plugins', standalonePlugin, 'plugin.json')), id);
  for (const character of roster.characters) {
    const operator = operators.find((entry) => entry.charId === `char_x_currency_roster_test_${character.id}`);
    if (character.standalonePlugin) {
      assert.equal(operator, undefined);
      for (const suffix of ['a', 'b'])
        assert.equal(data.chess[`chess_x_currency_roster_test_${character.id}_${suffix}`], undefined);
      continue;
    }
    assert.equal(operator?.name, shown(character.name));
    if (character.name === '星神阿哈') {
      assert.match(
        operator?.trait.desc,
        /^<获得时>获得1次免费特殊刷新。下次手动刷新商店时，所有格子均出现「欢愉神迹」/,
      );
      assert.ok(operator.trait.desc.endsWith(templateDescriptions[character.template]));
    } else assert.equal(operator?.trait.desc, templateDescriptions[character.template]);
    assert.equal(operator?.chess.tier, character.cost);
    assert.deepEqual(
      operator?.chess.bonds.map((id) => data.bonds[id].name),
      character.bonds,
    );
    const events = operator?.trait.dsl;
    if (character.template === 1) {
      assert.deepEqual(
        events.meta.on.map((trigger) => trigger.when),
        character.bonds.map(() => 'prepEnd'),
      );
      assert.ok(events.meta.on.every((trigger) => trigger.if.bondActive === trigger.do[0].layers.bond));
    } else if (character.template === 2) {
      assert.equal(events.meta.on[0].when, 'gain');
      assert.deepEqual(
        events.meta.on[0].do.map((effect) => effect.layers.bond),
        operator.chess.bonds,
      );
    } else {
      assert.equal(events.talents[0].when, 'skillStart');
      assert.equal(events.talents[0].do[0].layers.bond, 'selfActive');
    }
  }
  assert.equal(data.bonds.bond_x_currency_protocol_chimera_garden.thresholds[1], 5);
  assert.match(data.bonds.bond_x_currency_protocol_chimera_garden.desc, /【5名】/);
  for (const id of ['band_mech', 'band_pith']) {
    assert.match(data.bands[id].desc, /测试干员/);
    assert.match(data.bands[id].skills[0].desc, /测试干员/);
  }
  for (const c of visible)
    assert.equal(
      resolveTestChessId(
        testChessOptionLabel(consoleOptions.find((option) => option.id === c.chessId)),
        consoleOptions,
      ),
      c.chessId,
    );
  assert.ok(visible.every((c) => c.charId.startsWith('char_x_currency_roster_test_')));
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((cost) => visible.filter((c) => c.tier === cost).length),
    [0, 0, 0, 0, 7],
  );
  assert.ok(!visible.some((c) => c.name === shown('灵砂')));
  const art = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/currency-roster-test/plugin.json'), 'utf8')).assets
    .chars;
  const models = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'plugins/currency-roster-test/plugin.lock.json'), 'utf8'),
  ).spine;
  for (const c of visible) {
    // Star Rail pictures on cards and a standing or sticker model on the board. Effects stay borrowed.
    assert.equal(c.assets.avatar, c.charId);
    assert.equal(c.assets.portrait, c.charId);
    for (const kind of ['avatar', 'portrait', 'illust'])
      assert.equal(art[c.charId]?.[kind], `assets/art/${c.charId.slice(-3)}/${kind}.webp`);
    assert.equal(c.assets.spine, c.charId);
    assert.equal(c.fx.unit, 'char_140_whitew');
    const skel = art[c.charId].spine.front.skel;
    assert.deepEqual(models[skel].hits, { Attack: [0.6], Skill: [0.567] }, 'hit frames of the borrowed effects');
    // AimRange keeps attacks from cutting the skill clip, which shows a second sticker or a held pose.
    for (const name of ['Idle', 'AimRange', 'Start', 'Attack', 'Skill', 'Die'])
      assert.ok(models[skel].animations[name] > 0, name);
    assert.equal(models[skel].animations.Skill, 2.5);
  }
  for (const bond of roster.bonds) {
    const members = visible.filter((c) => c.bonds.some((id) => data.bonds[id].name === bond.name));
    assert.deepEqual(
      members.map((c) => c.name).sort(),
      bond.members
        .filter((name) => !standalone.some((c) => c.name === name))
        .map(shown)
        .sort(),
    );
    const record = Object.values(data.bonds).find((entry) => entry.name === bond.name);
    assert.deepEqual(record.thresholds, bond.thresholds);
    assert.equal(record.activeCount, bond.thresholds[0]);
  }
  for (const file of ['bands', 'choices', 'effects']) {
    const walk = (value) => {
      if (typeof value === 'string') return value.startsWith('chess_char_') && value.endsWith('_a') ? [value] : [];
      if (!value || typeof value !== 'object') return [];
      return Object.values(value).flatMap(walk);
    };
    assert.deepEqual(walk(data[file]), [], `${file} still grants an original roster character`);
  }
});

test('High-Cloud Quintet carries nine casts, rewards only deployed members and shares DMG once', (t) => {
  const set = composed(t, ['hsr-imbibitor-lunae', 'hsr-blade', 'hsr-bailu', 'hsr-jingliu', 'hsr-jing-yuan'], true);
  const id = 'bond_x_currency_protocol_high_cloud_quintet';
  const en = JSON.parse(contentSetFiles(set).get('i18n/en.json').body.toString('utf8')).files.bonds[id];
  assert.equal(en.name, 'High-Cloud Quintet');
  assert.match(en.desc, /Five Knights Synergy/);
  // A member that moves to its own plugin must keep its emblem in the cinematic.
  const pieces = Object.values(set.data.chess).filter((c) => c.bonds?.includes(id));
  for (const key of motifs) assert.equal(pieces.filter((c) => c.chessId.startsWith(`chess_x_${key}_`)).length, 2, key);
  assert.equal(pieces.length, 2 * motifs.length);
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
    const own = {
      '003': 'hsr_imbibitor_lunae_one',
      '012': 'hsr_blade_one',
      '025': 'hsr_jingliu_one',
      '036': 'hsr_bailu_one',
      '049': 'hsr_jing_yuan_one',
    }[suffix];
    const chess = 'chess_x_' + (own ?? 'currency_roster_test_' + suffix) + '_a';
    give(h.m, ps, chess, 'board', legalTileFor(h.m, ps, chess));
  };
  const start = () => {
    const input = ps.battleInput();
    input.bonds[id].layers = 0;
    const field = makeBattle({ data: new DataSource(set.data), players: [input] });
    field.b.start();
    // Jingliu's own kit needs an enemy in range, and the data-only fixture has no Lightning-Lord kit. The bond rules
    // below want members that cast freely.
    for (const u of field.b.allyUnits) if (/(jingliu|jing_yuan)_one_a$/.test(u.defId)) u.skill.rule = 'SP_FULL';
    assert.deepEqual(field.b.errors, []);
    return field;
  };
  deploy('049');
  deploy('025');
  assert.equal(ps.bonds[id].tier, 1);
  const first = start().b;
  const caster = first.allyUnits[0];
  for (let i = 0; i < 9; i++) assert.ok(caster.skill.activate('manual', { extra: true }));
  const spec = { kind: 'normal', players: [ps.battleInput()], spawns: [], round: 1 };
  const raw = compactResult(first.result());
  assert.equal(raw.perPlayer.p_0.quintetCasts, 9);
  const checked = validateClientResult(spec, raw);
  assert.ok(checked.ok, JSON.stringify(checked));
  const digest = resultDigest(raw);
  raw.perPlayer.p_0.quintetCasts = 10;
  assert.notEqual(resultDigest(raw), digest);
  assert.equal(validateClientResult(spec, raw).ok, false);
  h.m.phase = 'COMBAT';
  h.m.fields = [{ players: ['p_0'] }];
  h.m._finishCombat(() => checked.result);
  assert.equal(ps.battleInput().quintetCasts, 9);
  assert.equal(ps.privateView().bonds.find((b) => b.bondId === id).quintetCasts, 9);

  // Replay this snapshot with only two members. The extra casts still fire but grant no layers.
  const low = start();
  assert.equal(low.b.getPlayer('p_0').bonds[id].quintetCasts, 9);
  const live = low.b.allyUnits.find((u) => u.defId.endsWith('jing_yuan_one_a'));
  let extras = 0;
  low.b.on('skillStart', ({ reason }) => {
    if (reason === 'highCloudQuintet') extras++;
  });
  live.skill.gainSp(live.skill.spCost, 'bond');
  assert.ok(live.skill.activate('manual'));
  low.step();
  assert.equal(low.b._pp('p_0').quintetCasts, 0);
  assert.equal(low.b.getPlayer('p_0').bonds[id].quintetCasts, 0);
  assert.equal(low.b.getPlayer('p_0').bonds[id].layers, 0);
  assert.equal(extras, 2);
  assert.deepEqual(low.b.errors, []);

  // Two triggers without a target bank one bonus. A new deployment must not inherit it.
  for (const redeployed of [false, true]) {
    const field = start();
    const [leader, waiting] = field.b.allyUnits;
    waiting.skill.rule = 'SINGLE_ENEMY';
    waiting.skill.cooldownUntil = 99;
    let released = 0;
    field.b.on('skillStart', ({ unit, reason }) => {
      if (unit === waiting && reason === 'highCloudQuintet') released++;
    });
    for (let i = 0; i < 11; i++) assert.ok(leader.skill.activate('manual', { extra: true }));
    field.step();
    assert.equal(released, 0);
    const rewards = field.eventsOf('fx').filter((e) => e[1] === 'quintetSynergy');
    assert.deepEqual(
      rewards.map((e) => e[4].members.find((m) => m.id === waiting.id).count),
      [1, 1],
    );
    if (redeployed) waiting.deploySeq++;
    field.spawn('enemy_1422_lrsldr', {
      pos: [waiting.tileR, waiting.tileC],
      mods: { hpMul: 1000, speedMul: 0, atkMul: 0 },
    });
    for (let i = 0; i < 5; i++) field.step();
    assert.equal(released, redeployed ? 0 : 1);
    const spent = field.eventsOf('fx').filter((e) => e[1] === 'quintetSpent' && e[4].id === waiting.id);
    assert.deepEqual(
      spent.map((e) => e[4].count),
      redeployed ? [] : [0],
    );
    assert.equal(field.b._pp('p_0').quintetCasts, 0);
    assert.deepEqual(field.b.errors, []);
  }

  deploy('036');
  assert.equal(ps.bonds[id].tier, 2);
  const middle = start();
  const jingliu = middle.b.allyUnits.find((u) => u.defId.endsWith('jingliu_one_a'));
  assert.ok(jingliu.skill.activate('manual', { extra: true }));
  middle.step();
  assert.equal(middle.b._pp('p_0').layerGains[id], 3);
  assert.deepEqual(middle.b.errors, []);

  deploy('012');
  deploy('003');
  deploy('010');
  assert.equal(ps.bonds[id].tier, 3);
  const second = start();
  const b = second.b;
  const outside = b.allyUnits.find((u) => u.defId.endsWith('010_a'));
  const team = b.allyUnits.filter((u) => u !== outside && u.kind === 'op');
  assert.equal(team.length, 5);
  const trigger = team.find((u) => u.defId.endsWith('jing_yuan_one_a'));
  const casts = [];
  b.on('skillStart', ({ unit, reason }) => {
    if (reason === 'highCloudQuintet') casts.push(unit.id);
  });
  for (const u of team) {
    u.skill.cooldownUntil = 99;
    u.skill.gainSp(3, 'bond');
  }
  const energy = team.map((u) => u.skill.spTotal);
  assert.ok(outside.skill.activate('manual', { extra: true }));
  assert.equal(b._pp('p_0').quintetCasts, 9);
  assert.ok(trigger.skill.activate('manual', { extra: true }));
  second.step();
  assert.deepEqual(b.errors, []);
  assert.equal(b._pp('p_0').quintetCasts, 0);
  assert.equal(b._pp('p_0').layerGains[id], 5);
  const synergy = second.eventsOf('fx').find((e) => e[1] === 'quintetSynergy');
  assert.equal(synergy[4].members.length, 5);
  assert.ok(synergy[4].members.every((m) => m.count === 1 && m.defId === team.find((u) => u.id === m.id).defId));
  const dragon = team.find((u) => u.defId.includes('imbibitor_lunae'));
  // The standalone attack skills need an enemy in range and Bailu an injured ally, so their extra casts wait.
  const bailu = team.find((u) => u.defId.includes('hsr_bailu'));
  const blade = team.find((u) => u.defId.includes('hsr_blade'));
  assert.deepEqual(
    casts.slice().sort(),
    team
      .filter((u) => ![dragon, blade, bailu].includes(u))
      .map((u) => u.id)
      .sort(),
  );
  bailu.hp = 1;
  // Blade reaches his own tile and the tiles ahead, but not the one beside him.
  for (const pos of [
    [dragon.tileR - 1, dragon.tileC],
    [blade.tileR, blade.tileC],
  ])
    second.spawn('enemy_1422_lrsldr', { pos, mods: { hpMul: 1000, speedMul: 0, atkMul: 0 } });
  second.step();
  second.step();
  assert.deepEqual(casts.sort(), team.map((u) => u.id).sort());
  assert.ok(team.every((u, i) => u.skill.spTotal >= energy[i]));
  const foe = second.spawn('enemy_1422_lrsldr', { pos: [1, 1], mods: { hpMul: 1000, speedMul: 0 } });
  const damage = (source) => b.dealDamage({ source, target: foe, type: 'true', amount: 100 });
  for (const u of team) u.rangeKeySet = new Set([tileKey(outside), tileKey(trigger)]);
  assert.equal(b.getPlayer('p_0').bonds[id].layers, 5);
  assert.equal(damage(trigger), 122);
  assert.equal(damage(outside), 122);
  for (const u of team) u.rangeKeySet = new Set();
  assert.equal(damage(outside), 100);

  assert.deepEqual(b.errors, []);
});

test('Energy counts distinct board members and fills squad SP from a match snapshot', (t) => {
  const set = composed(t, ['hsr-summeretto-robin', 'hsr-evanescia', 'hsr-huohuo', 'hsr-himeko-departure'], true);
  const energy = 'bond_x_currency_protocol_energy';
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
    const chess = 'chess_x_' + (id.startsWith('hsr_') ? id : 'currency_roster_test_' + id);
    const tile = legalTileFor(h.m, ps, chess);
    give(h.m, ps, chess, 'board', tile);
    return tile.join(',');
  };
  ps.layers[energy] = 40;
  deploy('hsr_summeretto_robin_one_a');
  const duplicate = deploy('hsr_summeretto_robin_one_b');
  give(h.m, ps, 'chess_x_hsr_himeko_departure_one_a', 'hand');
  assert.equal(ps.bonds[energy].tier, 0);
  ps.board.delete(duplicate);
  const huohuo = deploy('hsr_huohuo_one_a');
  deploy('002_a'); // Clara, outside Energy
  assert.equal(ps.bonds[energy].tier, 1);
  const input = ps.battleInput();
  const battle = makeBattle({ data: new DataSource(set.data), players: [input] });
  battle.b.start();
  assert.deepEqual(battle.b.errors, []);
  assert.deepEqual(
    battle.b.allyUnits.map((u) => u.skill.activations),
    [0, 0, 0],
  );
  for (const { skill } of battle.b.allyUnits) {
    assert.ok(skill.spCost > 0);
    assert.equal(skill.spTotal, skill.spCost * skill.maxCharges);
  }
  const feiying = deploy('hsr_evanescia_one_a');
  assert.equal(ps.bonds[energy].tier, 2);
  ps.board.delete(feiying);
  ps.board.delete(huohuo);
  ps.recompute();
  assert.equal(ps.bonds[energy].active, false);
  assert.equal(ps.bonds[energy].layers, 40);
});

test('both redirected first-round strategy grants award test roster pieces', (t) => {
  const set = composed(t);
  for (const id of ['band_mech', 'band_pith']) {
    const h = makeMatch({ data: set.data, rules: set.rules, mode: 'coop', humans: 1, test: true, fake: true }).start();
    t.after(() => h.m.dispose());
    h.toPrep(1, { band: id });
    const expected = set.data.bands[id].params.chess;
    assert.ok(expected.startsWith('chess_x_currency_roster_test_'));
    assert.ok(
      h
        .ps('p_0')
        .allChess()
        .some((piece) => piece.id === expected),
      `${id} must award ${expected}`,
    );
  }
});

test('an inactive roster bond does not gain a prep-end trait layer', (t) => {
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
  const character = roster.characters.find(
    (c) =>
      !c.standalonePlugin &&
      c.template === 1 &&
      c.bonds.some((name) => roster.bonds.find((bond) => bond.name === name).thresholds[0] > 1),
  );
  const piece = Object.values(set.data.chess).find((c) => c.name === shown(character.name) && !c.isGolden);
  const bond = piece.bonds.find((id) => set.data.bonds[id].activeCount > 1);
  const ps = h.ps('p_0');
  assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id: piece.chessId } }), { ok: true });
  assert.equal(ps.bonds[bond].active, false);
  const before = ps.layers[bond] ?? 0;
  h.m.prepDeadline();
  assert.equal(ps.layers[bond] ?? 0, before);
});

test('English content keeps the original character name and the roster garden threshold', async (t) => {
  const set = composed(t, ['hsr-hysilens'], true);
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { chess: set.data.chess, bonds: set.data.bonds },
    langs: ['en'],
    overlay: async () => JSON.parse(files.get('i18n/en.json').body.toString('utf8')),
  });
  await store.setLocale('en');
  const options = testChessOptions(store.get('chess'), (name) => store.localeName(name), store.getRaw('chess'));
  const hysilens = options.filter((option) => option.sourceName === '海瑟音' && !option.isGolden);
  assert.equal(hysilens.length, 1, 'the placeholder is gone');
  assert.equal(hysilens[0].name, 'Hysilens');
  for (const option of hysilens) {
    assert.match(testChessOptionLabel(option), /海瑟音/);
    assert.equal(resolveTestChessId(testChessOptionLabel(option), options), option.id);
  }
  assert.match(store.get('bonds').bond_x_currency_protocol_chimera_garden.desc, /At 5 members/);
  assert.doesNotMatch(store.get('bonds').bond_x_currency_protocol_chimera_garden.desc, /At 6 members/);
  const dependencyEnglish = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'plugins/currency-protocol/i18n/en.json'), 'utf8'),
  );
  assert.match(dependencyEnglish.files.bonds.bond_x_currency_protocol_chimera_garden.desc, /At 6 members/);
});

test('test console grants a plugin character and fires its gain template', (t) => {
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
  const character = roster.characters.find((c) => !c.standalonePlugin && c.template === 2);
  const granted = Object.values(set.data.chess).find((c) => c.name === shown(character.name) && !c.isGolden);
  assert.ok(granted);
  const before = Object.fromEntries(granted.bonds.map((id) => [id, ps.layers[id] ?? 0]));
  assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id: granted.chessId } }), { ok: true });
  assert.ok(ps.allChess().some((piece) => piece.id === granted.chessId));
  for (const id of granted.bonds) assert.equal(ps.layers[id], before[id] + 1);
  assert.deepEqual(h.logs.error, []);
});

test('a template-one roster trait gains an active bond layer at the real prep deadline', (t) => {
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
  // Galactic Voyager repeats prep-end traits, so its members gain more than one layer.
  const character = roster.characters.find(
    (c) => !c.standalonePlugin && c.template === 1 && !c.bonds.includes('星间旅人'),
  );
  const piece = Object.values(set.data.chess).find((c) => c.name === shown(character.name) && !c.isGolden);
  const bond = piece.bonds[0];
  const ps = h.ps('p_0');
  assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id: piece.chessId } }), { ok: true });
  assert.deepEqual(
    h.m.handle('p_0', { t: 'g.test', cmd: 'bond', args: { id: bond, layers: ps.layers[bond] ?? 0, count: 5 } }),
    { ok: true },
  );
  assert.equal(ps.bonds[bond].active, true);
  const before = ps.layers[bond] ?? 0;
  h.m.prepDeadline();
  assert.equal(ps.layers[bond], before + 1);
});

test('test console distinguishes the normal and elite forms of a plugin character', (t) => {
  const set = composed(t, ['hsr-evernight-test']);
  const options = testChessOptions(set.data.chess);
  const evernight = options.filter((option) => option.name === '长夜月');
  assert.equal(evernight.length, 2);
  for (const option of evernight) assert.equal(resolveTestChessId(testChessOptionLabel(option), options), option.id);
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
  for (const id of ['chess_x_hsr_evernight_test_evernight_a', 'chess_x_hsr_evernight_test_evernight_b']) {
    assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id } }), { ok: true });
    assert.ok(ps.allChess().some((piece) => piece.id === id));
  }
});

test('the standalone plugins restore 60 shop operators with one entry per roster character', (t) => {
  const standalone = roster.characters.filter((c) => c.standalonePlugin);
  const { data } = composed(
    t,
    standalone.map((c) => c.standalonePlugin),
  );
  const gd = new GameData(data);
  const shop = gd.visibleChess.map((id) => gd.chess(id));
  assert.equal(shop.length, 60);
  assert.equal(testChessOptions(data.chess).length, 120);
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((cost) => shop.filter((c) => c.tier === cost).length),
    [13, 13, 13, 11, 10],
  );
  for (const { name, standalonePlugin, cost } of standalone) {
    const prefix = `char_x_${standalonePlugin.replaceAll('-', '_')}_`;
    const own = shop.filter((c) => c.charId.startsWith(prefix));
    assert.equal(own.length, 1, name);
    assert.equal(own[0].tier, cost, name);
    assert.ok(!shop.some((c) => c.name === shown(name)), name);
  }
  // Complete bond membership of all 60, from the design roster to the composed shop.
  const bondNames = (ids) => ids.map((id) => data.bonds[id].name).sort();
  const membership = (chess) => bondNames(chess.bonds);
  for (const { name, standalonePlugin, bonds } of roster.characters) {
    const prefix = standalonePlugin && `char_x_${standalonePlugin.replaceAll('-', '_')}_`;
    const own = shop.find((c) => (prefix ? c.charId.startsWith(prefix) : c.name === shown(name)));
    assert.ok(own, name);
    assert.deepEqual(membership(own), [...bonds].sort(), `${name} normal`);
    assert.deepEqual(membership(data.chess[own.chessId.replace(/_a$/, '_b')]), [...bonds].sort(), `${name} elite`);
  }
  for (const { name, members } of roster.bonds)
    assert.equal(shop.filter((c) => membership(c).includes(name)).length, members.length, name);
});

test('every compatible standalone character plugin has grantable normal and elite console choices', (t) => {
  const plugins = fs
    .readdirSync(path.join(ROOT, 'plugins'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .flatMap((entry) => {
      const file = path.join(ROOT, 'plugins', entry.name, 'plugin.json');
      if (!fs.existsSync(file)) return [];
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
      return manifest.requires?.['currency-protocol'] &&
        manifest.versions?.includes('act3autochess@V3_1') &&
        manifest.operators?.length &&
        entry.name !== 'currency-roster-test'
        ? [{ id: entry.name, manifest }]
        : [];
    });
  assert.ok(plugins.length >= 9, 'the current standalone character plugins are covered');
  const set = composed(
    t,
    plugins.map((plugin) => plugin.id),
  );
  const options = testChessOptions(set.data.chess);
  for (const { id: pluginId, manifest } of plugins) {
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
    for (const file of manifest.operators) {
      const operator = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins', pluginId, file), 'utf8'));
      for (const suffix of ['a', 'b']) {
        const id = `chess_${operator.charId.slice('char_'.length)}_${suffix}`;
        const option = options.find((choice) => choice.id === id);
        assert.ok(option, `${pluginId}: ${id} is missing from the console`);
        assert.equal(resolveTestChessId(testChessOptionLabel(option), options), id, pluginId);
        assert.deepEqual(
          h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id } }),
          { ok: true },
          `${pluginId}: ${id}`,
        );
      }
    }
  }
});

test('skill template grants only active bonds when the placeholder skill starts', async (t) => {
  const set = composed(t);
  await installOperatorTraits(set.data);
  setGameData(set.data);
  t.after(async () => {
    await installOperatorTraits(DATA);
    setGameData(null);
  });
  const placeholder = Object.values(set.data.chess).find((c) => c.name === shown('雪衣') && !c.isGolden);
  const h = makeBattle({ data: new DataSource(set.data), units: [{ chessId: placeholder.chessId, row: 10, col: 5 }] });
  h.step();
  const unit = h.b.allyUnits[0];
  const player = h.b.getPlayer(unit.ownerId);
  const active = placeholder.bonds[0];
  const inactive = placeholder.bonds[1];
  player.bonds[active] = { active: true, layers: 0 };
  if (inactive) player.bonds[inactive] = { active: false, layers: 0 };
  h.b.emit('skillStart', { unit });
  assert.equal(player.bonds[active].layers, 1);
  if (inactive) assert.equal(player.bonds[inactive].layers, 0);
  h.spawn('enemy_1422_lrsldr', { pos: [10, 6], mods: { hpMul: 100, speedMul: 0, atkMul: 0 } });
  assert.ok(
    h.runUntil(() => unit.skill.activations > 0, 30),
    'the placeholder skill should cast automatically',
  );
  assert.ok(player.bonds[active].layers > 1);
  assert.deepEqual(h.b.errors, []);
});

test('Heal bond composes the roster members, standalone members and localized layer tooltip', async (t) => {
  const id = 'bond_x_currency_protocol_healing';
  const names = ['hyacine', 'natasha', 'bailu', 'lingsha', 'luocha', 'huohuo'];
  const set = composed(
    t,
    names.map((name) => 'hsr-' + name),
    true,
  );
  const records = Object.values(set.data.chess);
  // Every member has its own plugin now.
  assert.ok(!records.some((c) => c.charId.startsWith('char_x_currency_roster_test_') && c.bonds.includes(id)));
  for (const name of names) {
    const prefix = 'char_x_hsr_' + name;
    const standalone = records.filter((c) => c.charId.startsWith(prefix));
    assert.ok(standalone.length > 0);
    assert.ok(
      standalone.every((c) => c.bonds.includes(id)),
      prefix,
    );
  }
  assert.deepEqual(set.data.bonds[id].thresholds, [2, 3]);
  // Exercise the real lobby bond counter: distinct base characters on the board, not copies or bench pieces.
  const gd = new GameData(set.data, 'mode_multi_normal');
  const a = set.data.chess.chess_x_hsr_huohuo_one_a;
  const b = set.data.chess.chess_x_hsr_luocha_one_a;
  const c = set.data.chess.chess_x_hsr_bailu_one_a;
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
    ['zh', '治疗', ['<2人口>', '<3人口>']],
    ['en', 'Heal', ['<2 Members>', '<3 Members>']],
    ['ja', '治癒', ['<2人>', '<3人>']],
    ['ko', '치유', ['<2명>', '<3명>']],
    ['zh-TW', '治療', ['<2人口>', '<3人口>']],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.equal(bond.name, name);
    for (const field of ['desc', 'descRaw', 'effectDesc', 'effectDescRaw']) {
      assert.ok(bond[field].includes(name), field + ': ' + name);
      if (lang === 'en') assert.doesNotMatch(bond[field], /\bHealing\b/);
    }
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
    checkRich(bond.descRaw, bond.desc, ['25%', '1.2%', '16%', '0.12%']);
    for (const [layers, hp, heal] of [
      [0, '25.0%', '16.00%'],
      [1, '26.2%', '16.12%'],
      [30, '61.0%', '19.60%'],
    ]) {
      const text = formatBondEffect(bond, layers);
      assert.doesNotMatch(text, /\{\d+[:}]/);
      checkRich(text, formatBondEffect({ ...bond, effectDescRaw: undefined }, layers), [hp, heal]);
    }
  }
});

test('Heal bond: two-member HP bonus and three-member per-source healing on the actual field', (t) => {
  const { data } = composed(t, ['hsr-huohuo']);
  const id = 'bond_x_currency_protocol_healing';
  const close = (actual, expected, message) =>
    assert.ok(Math.abs(actual - expected) < 1e-6, message ?? actual + ' vs ' + expected);
  const rec = (id, atk, rangeGrid, bonds = []) =>
    chessRec({ id, bonds, rangeGrid, stats: { maxHp: 1000, atk, cost: 0 }, skill: null });
  const extraChess = {
    healer_a: rec(
      'healer_a',
      100,
      [
        [0, 0],
        [0, 1],
        [0, 2],
        [-1, 1],
        [1, 1],
        [1, 2],
        [0, 3],
      ],
      [id],
    ),
    healer_b: rec(
      'healer_b',
      200,
      [
        [0, 0],
        [0, -1],
        [0, -2],
        [-1, -1],
        [1, -1],
        [1, 0],
        [0, 1],
      ],
      [id],
    ),
    healer_c: rec('healer_c', 300, [[0, 0]], [id]),
    outsider: rec('outsider', 500, [
      [0, 0],
      [0, 1],
      [0, -1],
    ]),
  };
  const sourceData = new DataSource({ ...data, chess: { ...data.chess, ...extraChess } });
  const unit = (chessId, uid, row, col) => ({ chessId, uid, row, col });
  const nearUnits = [
    unit('healer_a', 1, 10, 4),
    unit('healer_b', 2, 10, 6),
    unit('healer_c', 3, 9, 9),
    unit('outsider', 4, 11, 5),
    unit('outsider', 5, 10, 7),
    unit('outsider', 6, 11, 6),
    unit('outsider', 7, 12, 9),
  ];
  function field(tier, layers) {
    return makeBattle({
      data: sourceData,
      autoFinish: false,
      players: [
        {
          playerId: 'healing',
          side: 'L',
          seat: 0,
          bonds: { [id]: { active: tier > 0, tier, layers, count: tier + 1 } },
          units: nearUnits,
        },
        { playerId: 'partner', side: 'R', seat: 1, bonds: {}, units: [unit('outsider', 8, 10, 5)] },
      ],
    });
  }
  // Below threshold nothing changes. At the first active tier, every own operator gains HP,
  // including units outside the healing members' range, but not the partner's operators.
  for (const [tier, layers, hp] of [
    [0, 30, 1000],
    [1, 0, 1250],
    [1, 30, 1610],
  ]) {
    const h = field(tier, layers);
    h.step();
    for (const n of [1, 2, 3, 4, 5, 6, 7])
      close(
        h.unit(n).s.maxHp,
        hp,
        JSON.stringify({
          n,
          hp,
          actual: h.unit(n).s.maxHp,
          deployed: h.unit(n).deployed,
          alive: h.unit(n).alive,
          rawBond: !!h.b.data.raw.bonds?.[id],
          state: h.b.getPlayer('healing').bonds[id],
          errors: h.b.errors,
        }),
      );
    close(h.unit(8).s.maxHp, 1000);
    h.unit(8).hp = 200;
    h.step(60);
    close(h.unit(8).hp, 200);
    close(h.unit(1).stats.heal, 0);
  }
  const h = field(2, 30);
  const b = h.b;
  const a = h.unit(1),
    second = h.unit(2),
    third = h.unit(3);
  const full = h.unit(4),
    prohibited = h.unit(5),
    isolated = h.unit(6);
  const outOfRange = h.unit(7),
    ally = h.unit(8);
  const actual = [];
  const attempts = [];
  b.on('heal', ({ source, target }) => attempts.push({ source, target }));
  b.on('hpChanged', (ctx) => {
    if (ctx.kind === 'heal') actual.push(ctx);
  });
  h.step();
  for (const x of [a, second, third, full, prohibited, isolated, outOfRange]) close(x.s.maxHp, 1610);
  close(ally.s.maxHp, 1000);
  const token = b.spawnToken(a, 'token_healing_test', 9, 5, {
    def: { id: 'token_healing_test', stats: { maxHp: 500, atk: 0, cost: 0, blockCnt: 0 }, rangeGrid: [[0, 0]] },
    kit: {},
  });
  assert.ok(token);
  close(token.s.maxHp, 500);
  b.addBuff(prohibited, { key: 'healing_test_forbidden', flags: { healFree: true }, duration: 100 });
  b.addBuff(isolated, { key: 'healing_test_isolated', flags: { isolated: true }, duration: 100 });
  for (const x of [a, second, prohibited, isolated, outOfRange, ally, token]) x.hp = 100;
  // Current ATK, not base ATK, drives each heal.
  b.addBuff(a, { key: 'healing_test_atk', mods: { atkPct: 0.5 }, duration: 100 });
  const amtA = 150 * 0.196,
    amtB = 200 * 0.196;
  h.step(28);
  assert.equal(actual.length, 0);
  h.step();
  for (const x of [a, second, ally, token]) close(x.hp, 100 + amtA + amtB, x.defId);
  close(full.hp, full.s.maxHp);
  for (const x of [prohibited, isolated, outOfRange]) close(x.hp, 100);
  assert.ok(attempts.every(({ target }) => ![full, prohibited, isolated, outOfRange, third].includes(target)));
  assert.equal(actual.length, 8);
  assert.ok(actual.every(({ source, credit }) => source === credit && [a, second].includes(source)));
  close(a.stats.heal, 4 * amtA);
  close(second.stats.heal, 4 * amtB);
  close(third.stats.heal, 0);
  close(ally.stats.heal, 0);

  // Mid-battle layers affect both the cap and each subsequent pulse, without turning cap changes into healing.
  b.getPlayer('healing').bonds[id].layers = 0;
  const sourceAHp = a.hp;
  const beforeActual = actual.length;
  h.step();
  close(a.s.maxHp, 1250);
  close(a.hp, (sourceAHp * 1250) / 1610);
  assert.equal(actual.length, beforeActual);
  close(ally.s.maxHp, 1000);
  // A withdrawn member cannot emit pulses; redeploy starts a fresh one-second clock.
  h.step(14);
  b.retreat(a, { reason: 'test' });
  h.step(15);
  assert.equal(actual.filter((event) => event.source === a).length, 4);
  assert.equal(!!a.deployed, false);
  assert.ok(b.redeploy(a, { free: true }));
  h.step(29);
  assert.equal(actual.filter((event) => event.source === a).length, 4);
  h.step();
  assert.ok(actual.filter((event) => event.source === a).length > 4);
  b.kill(second);
  const afterDeath = actual.filter((event) => event.source === second).length;
  h.step(60);
  assert.equal(actual.filter((event) => event.source === second).length, afterDeath);
  const result = h.result();
  close(result.perPlayer.healing.healingDone, a.stats.heal + second.stats.heal + third.stats.heal);
  close(result.perPlayer.partner.healingDone, 0);
  assert.deepEqual(b.errors, []);

  // A real composed roster member uses the same path without a synthetic ID.
  const actualHealerRec = data.chess.chess_x_hsr_huohuo_one_a;
  for (const [sourceData, layers, maxHp, healRatio] of [
    [new DataSource(data), 1, 1741.56, 0.1612],
    [new DataSource({ enemies: {} }, new DataSource(data)), 0, 1725, 0.16],
  ]) {
    const real = makeBattle({
      data: sourceData,
      autoFinish: false,
      units: [unit(actualHealerRec.chessId, 1, 10, 4)],
      bonds: { [id]: { count: 3, active: true, tier: 2, layers } },
    });
    real.step();
    assert.equal(real.unit(1).base.maxHp, 1380);
    const source = real.unit(1);
    close(source.s.maxHp, maxHp);
    source.atkCd = 999;
    assert.ok(real.b.alliesInGrid(source).includes(source));
    source.hp = 1;
    const rate = source.s.atk * healRatio;
    real.step(29);
    close(source.hp, 1 + rate);
    close(source.stats.heal, rate);
    assert.deepEqual(real.b.errors, []);
  }
});

test('Break tooltip renders layer-specific bonuses in both original and English content', async (t) => {
  const set = composed(t, [], true);
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: set.data.bonds },
    langs: ['en'],
    overlay: async () => JSON.parse(files.get('i18n/en.json').body.toString('utf8')),
  });
  const check = () => {
    const bond = store.get('bonds').bond_x_currency_protocol_break;
    assert.ok(bond.desc.includes('150%'), bond.desc);
    for (const [layers, efficiency, bonus] of [
      [0, '50.0%', '35.0%'],
      [1, '50.2%', '35.8%'],
      [30, '56.0%', '59.0%'],
    ]) {
      const tooltip = formatBondEffect(bond, layers);
      assert.ok(tooltip.includes(efficiency), tooltip);
      assert.ok(tooltip.includes(bonus), tooltip);
      assert.doesNotMatch(tooltip, /\{\d+[:}]/);
    }
    return bond;
  };
  assert.equal(check().name, '\u51fb\u7834');
  await store.setLocale('en');
  const english = check();
  assert.equal(english.name, 'Break');
  assert.match(formatBondEffect(english, 1), /Efficiency/i);
  assert.match(formatBondEffect(english, 1), /DMG/i);
});

test('Toughness follows a single deployed Break member in the composed roster', (t) => {
  const { data } = composed(t);
  const piece = (name, uid, col) => ({
    chessId: Object.values(data.chess).find((c) => c.name === shown(name) && !c.isGolden).chessId,
    uid,
    row: 10,
    col,
  });
  const h = makeBattle({
    data: new DataSource(data),
    units: [piece('翡翠', 1, 3), piece('雪衣', 2, 5)],
    autoFinish: false,
  });
  h.step();
  h.spawn('enemy_1422_lrsldr', { pos: [10, 7], tag: 'boss' });
  const boss = h.b.enemies.find((e) => e.isBoss);
  assert.ok(boss);
  assert.deepEqual(
    h.b.snapshot().toughness.find((row) => row[0] === boss.id),
    [boss.id, 4000, 4000],
  );
  h.b.retreat(h.unit(2), { reason: 'test' });
  assert.equal(h.b.snapshot().toughness, undefined);
});

test('Break roster: tier-specific Toughness, Super Break payouts and percentage recovery', (t) => {
  const { data } = composed(t, [
    'hsr-lingsha',
    'hsr-rappa',
    'hsr-the-dahlia',
    'hsr-boothill',
    'hsr-fugue',
    'hsr-jing-yuan',
  ]);
  const names = ['波提欧', '雪衣', '乱破', '大丽花', '灵砂', '忘归人', '波提欧', '景元'];
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    timeLimit: 60,
    units: names.map((name, i) => ({
      chessId: Object.values(data.chess).find(
        (c) => (c.name === shown(name) || c.name === name) && !c.isGolden && c.charId.startsWith('char_x_'),
      ).chessId,
      uid: i + 1,
      row: 10,
      col: i + 1,
    })),
  });
  h.step();
  const b = h.b;
  const op = h.unit(1);
  const spawn = (tag) =>
    h.spawn('enemy_1422_lrsldr', { pos: [1, 1], tag, mods: { hpMul: 1000, speedMul: 0, atkMul: 0 } });
  const enemy = spawn();
  const id = 'bond_x_currency_protocol_break';
  const bonds = b.getPlayer(op.ownerId).bonds;
  const outsider = h.unit(8);
  const near = (v, w) => assert.ok(Math.abs(v - w) < 1e-6, v + ' vs ' + w);
  const hit = (u, target, desc = {}) => b.dealDamage(u, target, { amount: 10, type: 'arts', isAttack: true, ...desc });
  const extras = [];
  b.on('damageApplied', ({ credit, dmg, hpRemoved }) => {
    const tag = dmg.tags.find((x) => x === 'hsr:break' || x === 'hsr:superBreak');
    if (tag) extras.push({ tag, credit, hpRemoved });
  });
  const expectExtras = (source, expected) => {
    assert.equal(extras.length, expected.length);
    for (const [i, [tag, amount]] of expected.entries()) {
      assert.equal(extras[i].tag, 'hsr:' + tag);
      assert.equal(extras[i].credit, source);
      near(extras[i].hpRemoved, amount);
    }
    extras.length = 0;
  };

  // Without either active tier, the inherent basic reductions still work.
  // Standalone characters bring theirs in their own kits, which this data-only composition does not load.
  // `op` gets a stand-in for his: 10 per basic attack, once per attack and target.
  const struck = new Set();
  b.on('damageApplied', ({ source, target, dmg }) => {
    if (source !== op || !dmg.isAttack || dmg.isSkill) return;
    const key = `${dmg.attackId}:${target.id}`;
    if (dmg.attackId && struck.has(key)) return;
    struck.add(key);
    reduceToughness(b, op, target, 10);
  });
  bonds[id] = { active: false, tier: 0, layers: 30 };
  for (const [i, amount] of [10, 20, 0, 0, 0, 0, 0, 0].entries()) {
    const before = enemy.toughness;
    hit(h.unit(i + 1), enemy);
    near(before - enemy.toughness, amount);
  }
  // Keep natural attacks out of the explicitly driven damage/recovery cases below.
  for (const ally of h.allies()) ally.atkCd = 999;
  assert.equal(b.forceAttack(op, [enemy]), true);
  h.runUntil(() => enemy.toughness < 970, 3); // a ranged attack lands after its flight
  near(enemy.toughness, 960);
  hit(op, enemy, { isSkill: true });
  near(enemy.toughness, 960);
  expectExtras(op, []);
  const solo = spawn();
  solo.toughness = 1;
  hit(op, solo);
  expectExtras(op, [['break', 4000]]);
  hit(op, solo);
  expectExtras(op, []);

  // Three members: +50% efficiency and +35% damage at zero layers, member-only.
  bonds[id] = { active: true, tier: 1, layers: 0 };
  const otherTarget = spawn();
  for (const target of [enemy, otherTarget]) {
    const before = target.toughness;
    hit(op, target, { attackId: 501 });
    hit(op, target, { attackId: 501 });
    near(before - target.toughness, 15);
    hit(outsider, target);
    hit(outsider, target, { isAttack: false, isSkill: true });
    near(before - target.toughness, 15);
  }
  expectExtras(op, []);
  // At 30 layers that becomes +56% efficiency and +59% damage.
  bonds[id].layers = 30;
  const before = enemy.toughness;
  hit(op, enemy);
  near(before - enemy.toughness, 15.6);
  expectExtras(op, []);
  enemy.toughness = 1;
  hit(op, enemy);
  expectExtras(op, [['break', 6360]]);
  near(enemy.toughness, 0);
  assert.ok(enemy.s.flags.stun);
  const super3 = 6 * 15.6 * 1.59;
  near(reduceToughness(b, op, enemy, 10), super3);
  expectExtras(op, [['superBreak', super3]]);
  near(enemy.toughness, 0);
  hit(outsider, enemy);
  expectExtras(outsider, []);
  h.step(61);
  assert.ok(!enemy.s.flags.stun);
  near(enemy.toughness, (200 * 61) / 30);
  h.step(89);
  assert.equal(enemy.toughness, 1000);
  assert.equal(enemy.toughnessRecovering, false);

  // Xueyi and non-members reach exactly 1000 despite fractional reductions.
  bonds[id] = { active: true, tier: 2, layers: 20 };
  const mixed = spawn();
  for (let i = 0; i < 25; i++) hit(h.unit(2), mixed);
  for (let i = 0; i < 45; i++) hit(outsider, mixed);
  near(mixed.toughness, 5);
  assert.ok(extras.every(({ tag }) => tag === 'hsr:superBreak'));
  extras.length = 0;
  hit(outsider, mixed);
  assert.equal(mixed.toughness, 0);
  assert.ok(mixed.s.flags.stun);
  assert.equal(mixed.toughnessRecovering, true);
  expectExtras(outsider, [
    ['break', 4000],
    ['superBreak', 15],
  ]);

  // Five members: unbroken Super Break is 50% and every eligible outsider damage instance reduces by 5.
  const boss = spawn('boss');
  bonds[id] = { active: true, tier: 2, layers: 30 };
  assert.equal(boss.toughness, 4000);
  hit(op, boss);
  expectExtras(op, [['superBreak', 6 * 15.6 * 0.5 * 1.59]]);
  near(boss.toughness, 4000 - 15.6);
  const beforeOutside = boss.toughness;
  // Multiple independent damage instances in the same attack all count.
  hit(outsider, boss, { attackId: 601 });
  hit(outsider, boss, { attackId: 601 });
  // Some direct skill damage has no isAttack flag (normalised by the damage pipeline).
  hit(outsider, boss, { isAttack: false, isSkill: true });
  expectExtras(
    outsider,
    Array.from({ length: 3 }, () => ['superBreak', 15]),
  );
  near(boss.toughness, beforeOutside - 15);
  // Dot and real damage must not count as attack damage, even when marked as skills.
  hit(outsider, boss, { isAttack: false, isSkill: true, tags: ['skill', 'dot'] });
  hit(outsider, boss, { isAttack: false, isSkill: true, attackType: 'BUFF' });
  hit(outsider, boss, { type: 'true', isSkill: true });
  hit(outsider, boss, { isAttack: false });
  expectExtras(outsider, []);
  near(boss.toughness, beforeOutside - 15);

  // The threshold-crossing hit gets both the initial Break and pre-Break 50%, not 150%.
  boss.toughness = 1;
  const credit = outsider.stats.dmg;
  const direct = hit(outsider, boss);
  expectExtras(outsider, [
    ['break', 4000],
    ['superBreak', 15],
  ]);
  near(outsider.stats.dmg - credit - direct, 4015);
  assert.equal(boss.toughness, 0);
  assert.ok(boss.s.flags.stun);
  hit(outsider, boss, { isAttack: false, isSkill: true });
  expectExtras(outsider, [['superBreak', 45]]);
  near(boss.toughness, 0);
  const second = spawn();
  second.toughness = 1;
  hit(op, second);
  expectExtras(op, [
    ['break', 6360],
    ['superBreak', 74.412],
  ]);
  hit(op, second);
  expectExtras(op, [['superBreak', 223.236]]);

  // Verify the same formula also preserves caller-provided kit bonuses and target-side generic vulnerability.
  const bonus = { effect: 100, efficiency: 1.5, superBreak: 0.5 };
  const super5 = 6 * 30 * 3.06 * 2 * 2 * 1.59;
  const opCredit = op.stats.dmg;
  near(reduceToughness(b, op, boss, 30, bonus), super5);
  expectExtras(op, [['superBreak', super5]]);
  near(op.stats.dmg - opCredit, super5);
  b.addBuff(boss, { key: 'breakTest', duration: 1, mods: { dmgTakenMul: 1.1, physTakenMul: 2, artsTakenMul: 2 } });
  near(reduceToughness(b, op, boss, 30, bonus), super5 * 1.1);
  expectExtras(op, [['superBreak', super5 * 1.1]]);
  h.step(61);
  assert.ok(!boss.s.flags.stun);
  near(boss.toughness, (800 * 61) / 30);
  h.step(88);
  assert.ok(boss.toughnessRecovering);
  h.step();
  assert.equal(boss.toughness, 4000);
  assert.equal(boss.toughnessRecovering, false);
  assert.deepEqual(b.errors, []);
});

test('roster heals use the designed base and ally eligibility', (t) => {
  const data = new DataSource(composed(t).data);
  for (const [id, ratio] of [['010', 0]]) {
    const h = makeBattle({
      data,
      autoFinish: false,
      units: [
        { uid: 1, chessId: 'chess_x_currency_roster_test_' + id + '_a', row: 10, col: 4 },
        { uid: 2, chessId: 'chess_x_currency_roster_test_002_a', row: 10, col: 5 },
        { uid: 3, chessId: 'chess_x_currency_roster_test_007_a', row: 10, col: 6 },
        { uid: 4, chessId: 'chess_x_currency_roster_test_004_a', row: 9, col: 5 },
      ],
    });
    h.b.start();
    const [healer, main, neighbor, immune] = [1, 2, 3, 4].map((uid) => h.unit(uid));
    main.hp = 1;
    neighbor.hp = neighbor.maxHp / 2;
    immune.hp = immune.maxHp / 2;
    h.b.addBuff(immune, { key: 'test:noheal', flags: { noHeal: true }, duration: 2 });
    const amount = healer.s.atk * 0.5;
    h.step();
    assert.ok(Math.abs(main.hp - 1 - amount) < 1e-6, id);
    assert.ok(Math.abs(neighbor.hp - neighbor.maxHp / 2 - amount * ratio) < 1e-6, id);
    assert.equal(immune.hp, immune.maxHp / 2);
    assert.deepEqual(h.b.errors, []);
  }
});
