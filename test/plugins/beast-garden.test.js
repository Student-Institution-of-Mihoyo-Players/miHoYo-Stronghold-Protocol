import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  claimGarden,
  clearGardenRollOverlays,
  drawGardenOverlays,
  fillEmptyGardenSlots,
  gardenBattleInput,
  gardenState,
  gardenView,
  resizeGardenOverlays,
  syncGardens,
} from '../../server/match/beastGarden.js';
import { PHASE } from '../../shared/constants.js';
import { syntheticResult } from '../../server/match/fields.js';
import { highlightTarget } from '../../public/js/ui/spaceAnchor.js';
import { createRng } from '../../server/sim/rng.js';
import { installChimeras } from '../../server/sim/content/chimeras.js';
import { DATA, makeMatch, give, legalTileFor } from '../match/harness.js';
import { makeBattle } from '../helpers/battleHarness.js';
import { buildBattleSpec, createBattleFromSpec } from '../../server/sim/spec.js';
import { expandGameplayRecords } from '../../server/plugins/gameplayRecords.js';
import { SnapshotBuffer } from '../../public/js/render/interp.js';
import {
  ChimeraViews,
  PrepChimeraRoam,
  chimeraFacingScale,
  chimeraSpeechLine,
} from '../../public/js/render/chimeras.js';
import { dispatchOperatorTraits } from '../../server/match/operatorTraits.js';
import { resolveDetail } from '../../public/js/ui/detailPanel.js';

const bondId = 'bond_x_test_garden';

test('the first-party catalog validates as a bounded, data-driven bond record', () => {
  const record = JSON.parse(
    readFileSync(new URL('../../plugins/currency-protocol/modules/bonds/beast-garden/bond.json', import.meta.url)),
  ).entries[0];
  assert.deepEqual(expandGameplayRecords(DATA, [record], { pluginId: 'currency-protocol' }).problems, []);
  assert.deepEqual(record.value.thresholds, [3, 5]);
  assert.equal(record.value.garden.purchaseLayers, 2);
  assert.equal(record.value.garden.rallyRadius, 2);
  assert.equal(record.value.garden.overlayChance, 0.1);
  const bad = structuredClone(record);
  bad.value.garden.species[0].battle.effect.stat = 'notAStat';
  assert.ok(expandGameplayRecords(DATA, [bad], { pluginId: 'currency-protocol' }).problems.length);
  const badRoam = structuredClone(record);
  badRoam.value.garden.species[0].roam.purchaseSpeechChance = 2;
  assert.ok(expandGameplayRecords(DATA, [badRoam], { pluginId: 'currency-protocol' }).problems.length);
  const lines = record.value.garden.species[0].battle.speech;
  assert.equal(chimeraSpeechLine(lines.idle, 'en', 0), "Boss, you're so diligent~");
  assert.equal(chimeraSpeechLine(lines.moving, 'zh', 0), '老板真有想法呢~');
  assert.equal(record.value.garden.species[0].roam.purchaseSpeechChance, 0.1);
  assert.equal(record.value.garden.species[0].roam.movingSpeechChance, 0.2);
  assert.equal(record.value.garden.species[0].battle.effect.duration, 12);
  assert.equal(chimeraSpeechLine(lines.treasure, 'zh', 0), '老板捡到宝了');
  assert.equal(chimeraSpeechLine(lines.treasure, 'en', 0), 'Boss picked up a good one~');
});

test('active Garden inventory roams in prep, reacts to a successful purchase, and vanishes on deactivation', () => {
  const roam = new PrepChimeraRoam(() => 0);
  const species = {
    id: 'talker',
    visual: { spriteKey: 'chimera/talker', frames: 4, cycle: 0.6, width: 1, height: 0.7 },
    roam: { moveSpeed: 2, pause: 2, movingSpeechChance: 1, purchaseSpeechChance: 1 },
    speech: { idle: { zh: ['待机'] }, moving: { zh: ['移动'] }, treasure: { en: ['Treasure'] } },
  };
  const garden = { bondId, active: true, inventory: { talker: 1 }, species: [species] };
  const tiles = [
    [9, 0],
    [9, 1],
    [9, 2],
  ];
  roam.setState([garden], tiles);
  const key = roam.entries()[0].key;
  assert.equal(roam.entries().length, 1);
  assert.ok(roam.tick(0).some((event) => event.lines.zh?.[0] === '移动'));
  roam.tick(0.5);
  assert.ok(roam.entries()[0].x > 0);
  roam.setState([garden], tiles);
  assert.equal(roam.entries()[0].key, key, 'a prep state push preserves the same roaming companion');
  assert.equal(chimeraSpeechLine(roam.purchase().lines, 'zh'), 'Treasure');
  garden.active = false;
  roam.setState([garden], tiles);
  assert.deepEqual(roam.entries(), []);
  assert.equal(roam.purchase(), null);
  garden.active = true;
  roam.setState([garden], [[9, 0]]);
  assert.deepEqual(roam.tick(20), [], 'prep never speaks merely because an idle timer elapsed');
});

test('prep roaming follows the repositioned point and waits when there is no free ground', () => {
  const roam = new PrepChimeraRoam(() => 0);
  const garden = {
    bondId,
    active: true,
    inventory: { talker: 1 },
    species: config.species,
    rally: { row: 10, col: 2, radius: 2 },
  };
  const tiles = Array.from({ length: 11 }, (_, i) => [10, i]);
  roam.setState([garden], tiles);
  roam.tick(0.2);
  assert.ok(roam.entries()[0].x <= 4);
  garden.rally.col = 9;
  roam.setState([garden], tiles);
  for (let i = 0; i < 50; i++) {
    roam.tick(0.2);
    assert.ok(roam.entries()[0].x >= 7);
  }
  garden.rally = null;
  roam.setState([garden], tiles);
  assert.deepEqual(roam.entries(), []);
});

test('prep gardens keep independent rally components, including after one point moves', () => {
  const roam = new PrepChimeraRoam(() => 0);
  const garden = (id, col) => ({
    bondId: id,
    active: true,
    inventory: { talker: 1 },
    species: config.species,
    rally: { row: 10, col, radius: 2 },
  });
  const a = garden('a', 2),
    b = garden('b', 8);
  const tiles = [
    [10, 0],
    [10, 1],
    [10, 2],
    [10, 4],
    [11, 4],
    [12, 4],
    [12, 3],
    [10, 6],
    [10, 7],
    [10, 8],
  ];
  roam.setState([a, b], tiles);
  const agentA = roam.agents.get('a:talker:0'),
    agentB = roam.agents.get('b:talker:0');
  assert.deepEqual([...agentA.tiles].sort(), ['10,0', '10,1', '10,2']);
  assert.deepEqual([...agentB.tiles].sort(), ['10,6', '10,7', '10,8']);
  for (let i = 0; i < 12; i++) {
    roam.tick(0.25);
    assert.ok(agentA.x <= 2);
    assert.ok(agentB.x >= 6);
  }
  a.rally.col = 4;
  const prevX = agentB.x;
  roam.setState([a, b], tiles);
  assert.equal(agentB.x, prevX, 'moving one rally cannot reset the other garden');
  assert.ok(agentA.tiles.has('10,4'));
  assert.ok(!agentA.tiles.has('10,2'));
  roam.setState([a, b], []);
  assert.equal(roam.entries().length, 0);
});

test('rally range highlighting tolerates missing or throwing renderer hooks', () => {
  const calls = [];
  const view = {
    highlightTiles(tiles, style) {
      calls.push([tiles, style.group]);
      throw Error('renderer disposed');
    },
  };
  assert.doesNotThrow(() => highlightTarget(view, { row: 10, col: 5 }, 2));
  assert.equal(calls[0][0].length, 20, 'normal rectangle clips the 5x5 square');
  assert.equal(calls[0][1], 'gardenRally');
  assert.doesNotThrow(() => highlightTarget(view, null, 2));
  assert.deepEqual(calls[1], [[], 'gardenRally']);
  assert.doesNotThrow(() => highlightTarget(view, { row: 10, col: 5 }));
  assert.equal(calls[2][1], 'spaceAnchorTarget');
  assert.doesNotThrow(() => highlightTarget(null, null, 2));
});

test('a speech bubble stays attached to its moving companion', () => {
  const point = () => ({
    x: 0,
    y: 0,
    set(x, y) {
      this.x = x;
      this.y = y;
    },
  });
  class Container {
    constructor() {
      this.position = point();
    }
    addChild() {}
    destroy() {}
  }
  class Graphics extends Container {
    beginFill() {
      return this;
    }
    drawRoundedRect() {
      return this;
    }
    endFill() {
      return this;
    }
  }
  class Text extends Container {
    constructor() {
      super();
      this.width = 40;
      this.height = 16;
    }
  }
  const view = new ChimeraViews(
    { Container, Graphics, Text },
    { text: new Container() },
    { ui: () => null },
    () => ({ project: (x, y) => ({ x: x * 10, y: y * 10 }) }),
    () => 0,
  );
  view.speak('移动', 1, 2, 0, 'pet');
  assert.equal(view.bubbles[0].root.position.x, 10);
  view.sync([{ key: 'pet', x: 4, y: 2, visual: { spriteKey: 'missing', frames: 1 } }], 0.5);
  assert.equal(view.bubbles[0].root.position.x, 40);
  assert.equal(view.bubbles[0].root.position.y, 20);
});

test('prep idle speech waits 10–12 seconds, rolls 30%, and chooses a localized line at random', () => {
  const draws = [0, 0.5, 0.2, 0.8, 0.5];
  const roam = new PrepChimeraRoam(() => draws.shift() ?? 0);
  roam.setState(
    [
      {
        bondId,
        active: true,
        inventory: { talker: 1 },
        species: [
          {
            id: 'talker',
            roam: { idleSpeechMin: 10, idleSpeechMax: 12, idleSpeechChance: 0.3 },
            speech: { idle: { zh: ['甲', '乙', '丙'], en: ['A', 'B', 'C'] } },
          },
        ],
      },
    ],
    [[9, 0]],
  );
  assert.deepEqual(roam.tick(10.9), []);
  const events = roam.tick(0.1);
  assert.equal(events.length, 1);
  assert.equal(chimeraSpeechLine(events[0].lines, 'zh', events[0].index, events[0].roll), '丙');
  assert.equal(roam.agents.values().next().value.nextIdleAt, 22);
});

test('prep roaming can cross a visually sheltered low tile to reach a distant goal', () => {
  const roam = new PrepChimeraRoam(() => 0);
  const garden = {
    bondId,
    active: true,
    inventory: { talker: 1 },
    species: [{ id: 'talker', visual: { facing: 'left' }, roam: { moveSpeed: 2, pause: 2 }, speech: {} }],
  };
  roam.setState(
    [garden],
    [
      [9, 0],
      [9, 1],
      [9, 2],
      [9, 3],
      [9, 4],
    ],
    [
      [9, 0],
      [9, 4],
    ],
  );
  roam.tick(0);
  assert.equal(roam.agents.values().next().value.path.length, 4);
  assert.deepEqual(roam.entries()[0].heading, [1, 0]);
  roam.tick(2);
  assert.equal(roam.entries()[0].x, 4);
  assert.equal(chimeraFacingScale({ facing: 'left' }, 10, 1), -1, 'rightward movement flips left-facing source art');
  assert.equal(chimeraFacingScale({ facing: 'left' }, -10, -1), 1, 'leftward movement overrides timed turning');
  assert.equal(chimeraFacingScale({ facing: 'right' }, 10, -1), 1);
  roam.setState(
    [garden],
    [
      [9, 0],
      [9, 1],
      [9, 2],
      [9, 3],
      [9, 4],
      [12, 0],
    ],
    [
      [9, 0],
      [9, 4],
      [12, 0],
    ],
  );
  assert.equal(
    roam.agents.values().next().value.tiles.has('12,0'),
    false,
    'a small isolated pocket is not chosen for roaming',
  );
});
const config = {
  progressGoal: 40,
  overlayTier: 2,
  overlayChance: 1,
  species: [
    {
      id: 'talker',
      name: 'Talker',
      weight: 1,
      visual: { spriteKey: 'chimera/talker', frames: 4, cycle: 0.6, width: 1, height: 0.7 },
      battle: {
        cadence: 1,
        moveSpeed: 2,
        targetSide: 'ally',
        preferUnbuffed: true,
        area: { shape: 'square', radius: 1 },
        effect: { kind: 'buff', stat: 'aspd', value: 10, duration: 5, stack: 'refresh' },
        speech: {
          idleEvery: 12,
          idle: { zh: ['待机'], en: ['Idle'] },
          moving: { zh: ['移动'], en: ['Moving'] },
          afterBattle: { zh: ['战后'], en: ['After battle'] },
          treasure: { en: ['Treasure'] },
        },
      },
    },
  ],
};

function player() {
  const ps = {
    gd: { bondIds: [bondId], bond: () => ({ garden: config }) },
    m: { rngShop: createRng(3) },
    gardens: {},
    layers: {},
    bonds: { [bondId]: { active: false, tier: 0 } },
    shop: { slots: [{ id: 'operator' }, { id: 'item' }] },
    dirty() {},
  };
  return ps;
}

test('temporary garden thresholds are paid once across deployment, ensemble and expiry', () => {
  const ps = player();
  ps.layers[bondId] = 38;
  const bond = (ps.bonds[bondId] = { active: true, tier: 1, layers: 40 });
  syncGardens(ps);
  const state = gardenState(ps, bondId);
  assert.equal(state.pending, 2);
  bond.layers = 38;
  syncGardens(ps);
  ps.layers[bondId] = bond.layers = 40;
  syncGardens(ps);
  assert.equal(state.pending, 2);
  ps.bonds.bond_x_currency_protocol_girls_band = { active: true, tier: 2, layers: 78 };
  syncGardens(ps, { tempLayerGains: { [bondId]: 2 } });
  assert.equal(state.pending, 3);
  assert.equal(ps.layers[bondId], 40);
  syncGardens(ps, { layerGains: { [bondId]: 2 } });
  assert.equal(state.pending, 3);
});

test('garden milestone sampling respects the live cap while real and temporary gains stay separate', () => {
  const ps = player();
  ps.layers[bondId] = 20;
  const bond = (ps.bonds[bondId] = { active: true, tier: 1, layers: 20 });
  const band = (ps.bonds.bond_x_currency_protocol_girls_band = { active: true, tier: 2, layers: 980 });
  syncGardens(ps);
  syncGardens(ps, { layerGains: { [bondId]: 40 } });
  const state = gardenState(ps, bondId);
  assert.equal(state.rewardsGranted, 24);
  assert.equal(state.pending, 25, '24 milestones plus first activation, not the fictional 1000-layer milestone');
  assert.equal(ps.layers[bondId], 20, 'sampling must not mutate persistent layers');
  ps.layers[bondId] = bond.layers = 60; // real settlement still credits all 40 layers
  syncGardens(ps, { tempLayerGains: { [bondId]: 40 } });
  assert.equal(state.rewardsGranted, 24, 'temporary layers cannot bypass the cap');
  band.active = false;
  syncGardens(ps);
  assert.equal(state.pending, 25, 'the high-water mark survives expiry');
});

test('Final Assault settles temporary garden milestones only from real results leading to Hidden Core prep', () => {
  for (const [synthetic, nextPrep] of [
    [false, true],
    [true, true],
    [false, false],
  ]) {
    const data = structuredClone(DATA),
      id = 'victoriaShip';
    data.bonds[id].garden = config;
    data.bonds[id].thresholds = [1, 2];
    const h = makeMatch({ mode: 'coop', difficulty: 'HARD', humans: 4, data, fake: true }).start();
    try {
      h.drive(() => h.m.phase === PHASE.PREP && h.m.round === 14);
      const m = h.m,
        ps = h.ps('p_0');
      for (const p of m.order) {
        p.bondCountBonus.yanShip = 3;
        p.layers.yanShip = 400;
        p.recompute();
      }
      const member = data.bonds[id].members[0];
      give(m, ps, member, 'board', legalTileFor(m, ps, member));
      ps.layers[id] = 20;
      ps.recompute();
      const state = gardenState(ps, id);
      assert.equal(state.pending, 1);
      assert.ok(h.drive(() => m.phase === PHASE.FINAL_ASSAULT));
      const before = ps.layers[id];
      // The snapshot entering this battle contains Full Ensemble's temporary floor.
      ps.bonds.bond_x_currency_protocol_girls_band = { active: true, tier: 2, layers: 80 };
      if (synthetic) for (const f of m.fields) f.battle.result = () => syntheticResult(f.players);
      if (!nextPrep) m.hiddenLayerSum = 0;
      m._finalEnding = 'cleared';
      m.bossPool.hp = 0;
      m.runner.forceAll('cleared');
      assert.equal(ps.layers[id], before, 'milestone sampling cannot add the temporary floor to persistent layers');
      if (nextPrep) assert.ok(h.drive(() => m.phase === PHASE.PREP && m.round === 15));
      const rewards = !synthetic && nextPrep ? 2 : 0;
      assert.equal(state.rewardsGranted, rewards);
      assert.equal(state.pending, 1 + rewards);
      assert.ok(ps.layers[id] < 40, 'ordinary prep grants remain below the first milestone');
      ps.recompute();
      assert.equal(state.pending, 1 + rewards, 'the next prep cannot re-award these thresholds');
    } finally {
      h.m.dispose();
    }
  }
});

test('first activation grants once; rewards cover every slot then reveal exact original cards', () => {
  const ps = player(),
    original = ps.shop.slots;
  ps.layers[bondId] = 40;
  syncGardens(ps);
  assert.equal(gardenState(ps, bondId).pending, 0, 'inactive bonds store layers without releasing picks');
  ps.bonds[bondId] = { active: true, tier: 1 };
  syncGardens(ps);
  assert.equal(gardenState(ps, bondId).pending, 2);
  assert.deepEqual(gardenState(ps, bondId).overlays, ['talker', 'talker']);
  const cover = gardenView(ps)[0].overlays[0];
  assert.equal(cover.battle.effect.value, 10, 'the shop detail receives the species skill numbers');
  assert.equal(resolveDetail({ kind: 'chimera', chimera: cover }, null).chimera, cover);
  assert.equal(claimGarden(ps, bondId, 0), true);
  assert.equal(gardenState(ps, bondId).inventory.talker, 1);
  assert.equal(gardenState(ps, bondId).pending, 1);
  assert.equal(claimGarden(ps, bondId, 0), true);
  assert.equal(gardenState(ps, bondId).pending, 0);
  assert.equal(ps.shop.slots, original);
  ps.bonds[bondId] = { active: false, tier: 0 };
  syncGardens(ps);
  ps.bonds[bondId] = { active: true, tier: 1 };
  syncGardens(ps);
  assert.equal(gardenState(ps, bondId).pending, 0);
  ps.layers[bondId] = 80;
  syncGardens(ps);
  assert.equal(gardenState(ps, bondId).pending, 1);
  assert.equal(gardenView(ps)[0].progress, 80);
  assert.equal(gardenState(ps, bondId).rewardsGranted, 2);
  assert.equal(claimGarden(ps, bondId, 1), true);
  assert.equal(gardenState(ps, bondId).inventory.talker, 3);
  syncGardens(ps);
  assert.equal(gardenState(ps, bondId).pending, 0, 'recompute cannot award the same threshold twice');
  ps.layers[bondId] = 120;
  syncGardens(ps);
  assert.equal(gardenState(ps, bondId).pending, 1);
});

test('each layer-granting Garden operator grants layers when acquired, regardless of purchase source', () => {
  const ids = ['hsr-anaxa-test', 'hsr-evernight-test'];
  const chess = {},
    garrisons = {},
    owned = [];
  for (const id of ids) {
    const op = JSON.parse(readFileSync(new URL(`../../plugins/${id}/data/operator.json`, import.meta.url)));
    const chessId = `chess_${id}`;
    chess[chessId] = { charId: op.charId, isGolden: false };
    garrisons[id] = {
      garrisonId: id,
      operatorTrait: { charId: op.charId, elite: false, pluginId: id, spec: op.trait.dsl },
    };
    owned.push({ uid: owned.length + 1, id: chessId, kind: 'chess' });
  }
  chess.unrelated = { charId: 'char_unrelated', isGolden: false };
  const ps = { alive: true, gd: { raw: { garrisons }, chess: (id) => chess[id] }, allChess: () => owned };
  let layers = 0,
    combo = 0,
    gains = 0;
  const dispatcher = {
    _call(player, key, handler, hook) {
      handler[hook]?.(
        {
          incCounter: () => ++gains,
          addLayers: (id, amount) => {
            if (id === 'bond_x_currency_protocol_combo') {
              combo += amount;
              return;
            }
            if (['bond_x_currency_protocol_summon', 'bond_x_currency_protocol_dreamweave'].includes(id)) {
              assert.equal(amount, 2);
              return;
            }
            assert.equal(id, 'bond_x_currency_protocol_chimera_garden');
            layers += amount;
          },
        },
        {},
      );
    },
  };
  for (const piece of owned) {
    dispatchOperatorTraits(dispatcher, ps, 'onTraitGain', { piece, source: 'grant' });
    assert.equal(layers, piece.uid * 2 - 1);
  }
  dispatchOperatorTraits(dispatcher, ps, 'onTraitGain', { piece: { uid: 99, id: 'unrelated', kind: 'chess' } });
  dispatchOperatorTraits(dispatcher, ps, 'onTraitGain', { piece: { uid: 100, id: 'item', kind: 'item' } });
  dispatchOperatorTraits(dispatcher, ps, 'onBuy', { piece: owned[0] });
  assert.equal(layers, owned.length * 2 - 1);
  assert.equal(combo, 1);
  for (const total of [3, 6, 10, 14]) {
    dispatchOperatorTraits(dispatcher, ps, 'onTraitGain', { piece: owned[0], source: 'grant' });
    assert.equal(combo, total);
    assert.equal(layers, total + 2);
  }
});

test('tier-two covers are independent and inventory enters battle only while active', () => {
  const ps = player();
  ps.bonds[bondId] = { active: true, tier: 2 };
  drawGardenOverlays(ps, { rolled: true });
  assert.equal(claimGarden(ps, bondId, 0), true);
  assert.equal(gardenState(ps, bondId).overlays[1], 'talker');
  assert.equal(gardenBattleInput(ps).length, 1);
  ps.bonds[bondId] = { active: false, tier: 0 };
  assert.equal(gardenBattleInput(ps).length, 0);
  assert.equal(gardenState(ps, bondId).inventory.talker, 1);
});

test('a newly earned full-shop pick preserves existing roll covers until every free pick is claimed', () => {
  const ps = player();
  ps.bonds[bondId] = { active: true, tier: 2 };
  drawGardenOverlays(ps, { rolled: true });
  const state = gardenState(ps, bondId);
  assert.deepEqual(state.rollOverlays, ['talker', 'talker']);
  state.overlays[1] = null;
  state.rollOverlays[1] = null;
  ps.layers[bondId] = 40;
  state.firstGranted = true;
  syncGardens(ps);
  assert.equal(state.pending, 1);
  assert.deepEqual(state.overlays, ['talker', 'talker'], 'the reward covers the previously uncovered slot too');
  assert.equal(claimGarden(ps, bondId, 0), true);
  assert.equal(state.pending, 0);
  assert.deepEqual(state.overlays, ['talker', null], 'the untouched roll cover returns');
  assert.equal(claimGarden(ps, bondId, 0), true);
  assert.equal(state.inventory.talker, 2);
});

test('level-up shifts item covers and fills new reward slots; combat clears only unfrozen roll covers', () => {
  const ps = player();
  ps.shop.slots = [{ id: 'chess' }, { id: 'item' }];
  ps.bonds[bondId] = { active: true, tier: 2 };
  drawGardenOverlays(ps, { rolled: true });
  const state = gardenState(ps, bondId);
  state.pending = 1;
  drawGardenOverlays(ps);
  ps.shop.slots = [{ id: 'chess' }, null, { id: 'item' }, null];
  resizeGardenOverlays(ps, 1, 2, 2, 4);
  assert.deepEqual(state.overlays, ['talker', 'talker', 'talker', 'talker']);
  assert.deepEqual(state.rollOverlays, ['talker', null, 'talker', null]);
  assert.equal(claimGarden(ps, bondId, 1), true);
  assert.deepEqual(state.overlays, ['talker', null, 'talker', null]);
  ps.shop.slots = [null, null, { id: 'item', frozen: true }, null];
  clearGardenRollOverlays(ps);
  assert.deepEqual(state.overlays, [null, null, 'talker', null]);
});

test('bots claim covers before their ordinary shop logic runs', () => {
  const ps = player();
  ps.isBot = true;
  ps.bonds[bondId] = { active: true, tier: 2 };
  const slots = ps.shop.slots;
  drawGardenOverlays(ps, { rolled: true });
  assert.equal(gardenState(ps, bondId).inventory.talker, 2);
  assert.deepEqual(gardenState(ps, bondId).overlays, [null, null]);
  assert.equal(ps.shop.slots, slots);
});

test('free Chimera covers are claimed automatically by bots and autoplay and survive refresh', () => {
  for (const mode of ['isBot', 'autoplay', 'manual']) {
    const ps = player();
    ps[mode] = true;
    ps.bonds[bondId] = { active: true, tier: 1 };
    ps.shop.slots = [{ id: 'operator', sold: true }, null, { id: 'item' }];
    const state = gardenState(ps, bondId);
    fillEmptyGardenSlots(ps, bondId, 2);
    if (mode === 'manual') {
      assert.deepEqual(state.overlays, ['talker', 'talker']);
      assert.deepEqual(state.inventory, {});
      assert.equal(claimGarden(ps, bondId, 0), true);
      assert.equal(claimGarden(ps, bondId, 1), true);
    }
    assert.equal(state.inventory.talker, 2);
    assert.equal(state.overlays.some(Boolean), false);
    assert.equal(state.rollOverlays.some(Boolean), false);
    assert.equal(ps.shop.slots[0].sold, true);
    assert.equal(ps.shop.slots[1], null);
    assert.deepEqual(ps.shop.slots[2], { id: 'item' });
    drawGardenOverlays(ps, { rolled: true });
    assert.equal(state.inventory.talker, 2, 'the next tier-one refresh keeps the claimed companions');
    assert.equal(state.overlays.some(Boolean), false);
  }
});

test('battle companion crosses occupied tiles and applies a refreshable 3x3 buff', () => {
  const ownerId = 'p1',
    events = {},
    buffs = [],
    speeches = [];
  const ally = { id: 1, ownerId, x: 2, y: 2, alive: true, deployed: true, lastAttackAt: 1, findBuff: () => ({}) };
  const target = { id: 3, ownerId, x: 4, y: 2, alive: true, deployed: true, lastAttackAt: 1, findBuff: () => null };
  const enemy = { id: 2, x: 3, y: 2, alive: true, deployed: true };
  const battle = {
    time: 0,
    players: [
      {
        playerId: ownerId,
        input: {
          chimeras: [
            {
              key: 'a',
              bondId,
              speciesId: 'talker',
              visual: config.species[0].visual,
              battle: config.species[0].battle,
            },
          ],
        },
      },
    ],
    units: [ally, target, enemy],
    grid: { groundPassable: (r, c) => r === 2 && c >= 2 && c <= 5 },
    allies: () => [ally, target],
    aliveEnemies: () => [enemy],
    on: (name, fn) => {
      events[name] = fn;
    },
    addBuff: (unit, buff) => buffs.push({ unit, buff }),
    fx: (name, payload) => speeches.push({ name, payload }),
  };
  installChimeras(battle);
  Object.assign(battle.chimeraAgents[0], { ready: true, x: 2, y: 2, nextAt: 0 });
  battle.time = 1.1;
  events.tick({ dt: 0.5 });
  assert.equal(battle.chimeraAgents[0].ready, true);
  assert.equal(battle.chimeraAgents[0].target, target, 'an unbuffed ally takes priority');
  assert.equal(battle.chimeraAgents[0].x, enemy.x);
  events.tick({ dt: 1 });
  assert.ok(buffs.some(({ unit, buff }) => unit === target && buff.mods.aspd === 10 && buff.refresh === 'replace'));
  assert.equal(battle.chimeraAgents[0].path, null);
  const agent = battle.chimeraAgents[0];
  agent.spec = { ...agent.spec, effect: { ...agent.spec.effect, stack: 'independent', maxStacks: 3 } };
  Object.assign(agent, { path: [], target, nextAt: Infinity, nextSpeechAt: Infinity });
  events.tick({ dt: 0 });
  assert.ok(buffs.some(({ unit, buff }) => unit === target && buff.refresh === 'independent' && buff.maxStacks === 3));
  agent.nextAt = 0;
  target.findBuff = () => ({});
  battle.time = 9.5;
  events.tick({ dt: 0 });
  assert.equal(
    battle.chimeraAgents[0].target,
    ally,
    'an existing buff does not prevent a refresh when everyone has it',
  );
  assert.ok(speeches.some((e) => e.name === 'chimeraSpeech' && e.payload.lines?.en?.[0] === 'Moving'));
  events.battleEnd({ result: {} });
  assert.ok(speeches.some((e) => e.payload.lines?.en?.[0] === 'After battle'));
});

test('battle companions spawn on the rally component even when a closer ally is in an isolated pocket', () => {
  const hooks = {},
    buffs = [];
  const tiles = [
    [2, 0],
    [2, 1],
    [2, 2],
    [2, 4],
    [3, 4],
    [4, 4],
    [4, 3],
  ];
  const passable = new Set(tiles.map((p) => p.join(',')));
  const allies = [
    { id: 1, ownerId: 'p1', x: 4, y: 3, alive: true, deployed: true },
    { id: 2, ownerId: 'p1', x: 0, y: 2, alive: true, deployed: true },
  ];
  const rally = { row: 2, col: 2, radius: 2 };
  const battle = {
    time: 0,
    players: [
      {
        playerId: 'p1',
        input: {
          chimeras: [
            {
              key: 'a',
              bondId,
              speciesId: 'talker',
              rally,
              visual: config.species[0].visual,
              battle: config.species[0].battle,
            },
          ],
        },
      },
    ],
    grid: { rect: { r0: 0, r1: 4, c0: 0, c1: 4 }, groundPassable: (r, c) => passable.has([r, c].join(',')) },
    units: allies,
    allies: () => allies,
    aliveEnemies: () => [],
    _boardTile: (_player, row, col) => [row, col],
    on(name, fn) {
      hooks[name] = fn;
    },
    fx() {},
    addBuff(unit) {
      buffs.push(unit.id);
    },
  };
  installChimeras(battle);
  hooks.tick({ dt: 0.1 });
  const agent = battle.chimeraAgents[0];
  assert.equal(agent.ready, true);
  assert.ok(agent.x <= 2, 'must not start beside the first ally across the impassable gap');
  for (let i = 1; i <= 30; i++) {
    battle.time = i * 0.1;
    hooks.tick({ dt: 0.1 });
    assert.ok(agent.x <= 2);
  }
  assert.ok(buffs.includes(2), 'the reachable ally receives support');
  assert.ok(!buffs.includes(1));
});

test('same-species companions reserve different reachable targets and can share one as a fallback', () => {
  const hooks = {};
  const allies = [1, 7].map((x, i) => ({
    id: i + 1,
    ownerId: 'p1',
    x,
    y: 2,
    alive: true,
    deployed: true,
    lastAttackAt: 1,
    findBuff: () => null,
  }));
  const species = structuredClone(config.species[0]);
  species.battle.preferDistinctTargets = true;
  species.battle.preferAttacking = true;
  const battle = {
    time: 1.1,
    units: allies,
    grid: {
      groundPassable: (r, c) => r === 2 && c >= 1 && c <= 7,
      tile: (r, c) => ({ height: r === 1 && c === 5 ? 'HIGH' : 'LOW' }),
    },
    players: [
      {
        playerId: 'p1',
        input: {
          chimeras: [0, 1].map((i) => ({
            key: `talker:${i}`,
            bondId,
            speciesId: 'talker',
            visual: species.visual,
            battle: species.battle,
          })),
        },
      },
    ],
    allies: () => allies,
    aliveEnemies: () => [],
    on: (name, fn) => {
      hooks[name] = fn;
    },
    fx() {},
  };
  installChimeras(battle);
  battle.chimeraAgents.forEach((agent, i) => Object.assign(agent, { ready: true, x: i + 3, y: 2, nextAt: 0 }));
  hooks.tick({ dt: 0 });
  assert.deepEqual(
    battle.chimeraAgents.map((a) => a.target?.id),
    [1, 2],
    'the second companion crosses a visually sheltered tile for the unreserved ally',
  );
  allies[1].alive = false;
  battle.chimeraAgents.forEach((a) => Object.assign(a, { path: null, target: null, nextAt: 0 }));
  battle.time = 2.2;
  hooks.tick({ dt: 0 });
  assert.deepEqual(
    battle.chimeraAgents.map((a) => a.target?.id),
    [1, 1],
    'a reservation does not prevent casting when only one target remains',
  );
});

test('a high-ground-only lineup still spawns its companion on an open field tile and speaks', () => {
  const hooks = {},
    speeches = [];
  const ally = { id: 1, ownerId: 'p1', x: 0, y: 0, alive: true, deployed: true };
  const battle = {
    time: 0,
    players: [
      {
        playerId: 'p1',
        input: {
          chimeras: [
            {
              key: 'a',
              bondId,
              speciesId: 'talker',
              visual: config.species[0].visual,
              battle: config.species[0].battle,
            },
          ],
        },
      },
    ],
    units: [ally],
    grid: {
      rect: { r0: 0, r1: 3, c0: 0, c1: 4 },
      groundPassable: (r, c) => r === 2 && c === 3,
      tile: () => ({ height: 'LOW' }),
    },
    allies: () => [ally],
    aliveEnemies: () => [],
    on: (name, fn) => {
      hooks[name] = fn;
    },
    fx: (name, payload) => speeches.push({ name, payload }),
  };
  installChimeras(battle);
  hooks.tick({ dt: 0.1 });
  assert.equal(battle.chimeraAgents[0].ready, true);
  assert.deepEqual([battle.chimeraAgents[0].y, battle.chimeraAgents[0].x], [2, 3]);
  battle.time = 3.1;
  hooks.tick({ dt: 0.1 });
  assert.ok(speeches.some((e) => e.name === 'chimeraSpeech' && e.payload.lines?.en?.[0] === 'Idle'));
});

test('garden purchases, rally placement, reserved ground and replay range', (t) => {
  const data = structuredClone(DATA),
    id = 'victoriaShip';
  data.bonds[id].garden = { ...config, purchaseLayers: 2, rallyRadius: 2 };
  data.bonds[id].thresholds = [1, 2];
  const h = makeMatch({ mode: 'solo', data, fake: true });
  t.after(() => h.m.dispose());
  h.start();
  h.toPrep();
  const ps = h.ps('p_0'),
    chessId = data.bonds[id].members[0];
  ps.shop.slots[0] = { kind: 'chess', id: chessId, basePrice: 0 };
  assert.equal(ps.buy(0).ok, true);
  assert.equal(ps.layers[id], 2);
  assert.ok(ps.buy(0).error);
  assert.equal(ps.layers[id], 2);
  give(h.m, ps, chessId, 'board', legalTileFor(h.m, ps, chessId));
  const state = ps.gardens[id];
  assert.ok(state.rally);
  assert.equal(ps.board.size, 1);
  assert.equal(claimGarden(ps, id, 0), true);
  assert.equal(ps.layers[id], 2);
  ps.bonds[id].tier = 2;
  drawGardenOverlays(ps, { rolled: true });
  ps.addLayers(id, 36);
  assert.equal(claimGarden(ps, id, 0), true);
  assert.equal(ps.layers[id], 40);
  assert.equal(state.pending, 1);
  assert.equal(claimGarden(ps, id, 0), true);
  assert.equal(ps.layers[id], 40);
  const place = (row, col) => h.m._handle(ps, { t: 'g.gardenRally', bondId: id, row, col });
  const [r, c] = [...ps.board.keys()][0].split(',').map(Number);
  assert.ok(place(r, c).error);
  const [key] = [...ps.deployMap()].find(
    ([k, v]) => v === 'melee' && !ps.board.has(k) && k !== state.rally.row + ',' + state.rally.col,
  );
  const [row, col] = key.split(',').map(Number);
  assert.equal(place(row, col).ok, true);
  assert.equal(ps._legal([...ps.board.values()][0], row, col), false);
  assert.deepEqual(ps.privateView().shop.gardens[0].rally, { row, col, radius: 2 });
  const b = createBattleFromSpec(buildBattleSpec(h.m._normalOpts(ps)), h.m.ds);
  for (let i = 0; i < 160; i++) {
    b.step();
    assert.equal(b.chimeraAgents.length, 3);
    for (const agent of b.chimeraAgents) {
      assert.ok(agent.ready);
      assert.ok(Math.abs(agent.x - col) <= 2 && Math.abs(agent.y - row) <= 2);
    }
  }
});

test('a real prep match exposes covers and accepts a free claim without touching its shop card', (t) => {
  const data = structuredClone(DATA),
    id = 'victoriaShip';
  data.bonds[id].garden = config;
  data.bonds[id].thresholds = [1, 2];
  const h = makeMatch({ mode: 'solo', data, fake: true });
  t.after(() => h.m.dispose());
  h.start();
  h.toPrep();
  const ps = h.ps('p_0'),
    chessId = data.bonds[id].members[0];
  give(h.m, ps, chessId, 'board', legalTileFor(h.m, ps, chessId));
  const before = ps.shop.slots.map((s) => s && { ...s });
  assert.equal(ps.privateView().shop.gardens[0].pending, 1);
  assert.equal(ps.privateView().shop.gardens[0].overlays.length, before.length);
  const funds = ps.funds,
    buys = ps.stats.buys;
  assert.deepEqual(h.m._handle(ps, { t: 'g.chimera', bondId: id, slot: 0 }), { ok: true });
  assert.deepEqual(ps.shop.slots, before);
  assert.equal(ps.funds, funds);
  assert.equal(ps.stats.buys, buys);
  assert.equal(ps.privateView().shop.gardens[0].inventory.talker, 1);
  const combatOpts = h.m._normalOpts(ps);
  assert.equal(combatOpts.players[0].chimeras?.length, 1, 'the claimed companion reaches the real match combat input');
  const combat = makeBattle({
    data: h.m.ds,
    stageId: combatOpts.stageId,
    rect: combatOpts.rect,
    players: combatOpts.players,
    routes: combatOpts.routes,
    autoFinish: false,
  });
  combat.step();
  assert.equal(combat.b.chimeraAgents?.[0]?.ready, true, 'it appears on this match stage after combat starts');
  assert.equal(combat.b.snapshot().chimeras?.length, 1);
  const spec = buildBattleSpec(combatOpts);
  const clientBattle = createBattleFromSpec(spec, h.m.ds);
  clientBattle.step();
  assert.equal(clientBattle.snapshot().chimeras?.length, 1, 'the client-combat spec preserves the companion');
  ps.addLayers(id, 2, { reason: 'test:operator-trait' });
  assert.equal(ps.privateView().bonds.find((b) => b.bondId === id).layers, 2);
  assert.equal(ps.privateView().shop.gardens[0].progress, 2);
  ps.addLayers(id, 38, { reason: 'test:operator-trait' });
  assert.equal(ps.privateView().bonds.find((b) => b.bondId === id).layers, 40);
  assert.equal(ps.privateView().shop.gardens[0].pending, 1);
  ps.recompute();
  assert.equal(ps.privateView().shop.gardens[0].pending, 1);
});

test('the real Battle publishes Chimera positions and applies the configured buff', () => {
  const h = makeBattle({
    players: [
      {
        playerId: 'p1',
        seat: 0,
        side: 'L',
        colOffset: 0,
        units: [{ uid: 1, kind: 'chess', chessId: 'chess_char_1_01_a', row: 10, col: 4 }],
        bonds: {},
        chimeras: [
          {
            key: 'test:talker:0',
            bondId,
            speciesId: 'talker',
            visual: config.species[0].visual,
            battle: config.species[0].battle,
          },
        ],
      },
    ],
    autoFinish: false,
  });
  h.step();
  const unit = h.b.allies('p1')[0],
    base = unit.s.aspd;
  const agent = h.b.chimeraAgents[0];
  assert.ok(agent.ready);
  assert.notDeepEqual([agent.x, agent.y], [unit.x, unit.y], 'the companion starts outside the operator model');
  h.run(2);
  const snap = h.b.snapshot();
  assert.equal(snap.chimeras?.[0]?.[0], 'test:talker:0');
  assert.ok(unit.s.aspd >= base + 10);
});

test('multiple battle companions spawn separately and roam while waiting for their next effect', () => {
  const species = structuredClone(config.species[0]);
  species.battle.idleRoam = { pause: 0.5, minDistance: 2 };
  const entries = [0, 1].map((i) => ({
    key: `test:talker:${i}`,
    bondId,
    speciesId: 'talker',
    visual: species.visual,
    battle: species.battle,
  }));
  const h = makeBattle({
    players: [
      {
        playerId: 'p1',
        seat: 0,
        side: 'L',
        colOffset: 0,
        units: [{ uid: 1, kind: 'chess', chessId: 'chess_char_1_01_a', row: 10, col: 4 }],
        bonds: {},
        chimeras: entries,
      },
    ],
    autoFinish: false,
  });
  h.step();
  const start = h.b.chimeraAgents.map((a) => [a.x, a.y]);
  assert.equal(new Set(start.map((p) => p.join(','))).size, 2);
  h.run(2);
  assert.ok(h.b.chimeraAgents.some((a, i) => a.x !== start[i][0] || a.y !== start[i][1]));
  assert.equal(h.b.snapshot().chimeras.length, 2);
  const [agent] = h.b.chimeraAgents;
  agent.path = [[agent.y, agent.x + 1]];
  assert.deepEqual(h.b.snapshot().chimeras[0].slice(6), [1, 0], 'battle publishes the next travel direction');
});

test('the field interpolates companion positions between authoritative snapshots', () => {
  const buffer = new SnapshotBuffer({ delay: 0 });
  buffer.push(
    { fieldId: 'test', t: 0, units: [], chimeras: [['a', 'p1', config.species[0].visual, 2, 2, true, 1, 0]] },
    0,
  );
  buffer.push({ fieldId: 'test', t: 1, units: [], chimeras: [['a', 'p1', null, 4, 2, false, null, null]] }, 1);
  assert.deepEqual(
    buffer.chimerasAt(0.5).map((c) => [c.x, c.y]),
    [[3, 2]],
  );
  assert.deepEqual(buffer.chimerasAt(0.5)[0].heading, [1, 0]);
  assert.deepEqual(buffer.chimerasAt(1)[0].visual, config.species[0].visual);
  assert.equal(buffer.chimerasAt(1)[0].heading, null);
});
