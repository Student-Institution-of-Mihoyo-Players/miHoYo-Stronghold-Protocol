// Tribbie (缇宝), composed without media.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { ROOT } from '../../server/data.js';
import { createPluginRegistry } from '../../server/plugins/registry.js';
import { packPlugin } from '../../server/plugins/pack.js';
import { nodeSha256 } from '../../server/plugins/identity.js';
import { buildContentSet, contentSetFiles } from '../../server/plugins/contentSet.js';
import { DataSource } from '../../server/sim/simdata.js';
import { setGameData } from '../../server/sim/content/support/index.js';
import { resetExtensions } from '../../server/sim/content/extensions.js';
import { budgetUsed } from '../../server/sim/content/dsl/budget.js';
import { loadScripts } from '../../shared/plugins/scriptLoad.js';
import { installOfficialBounds } from '../../shared/plugins/officialBounds.js';
import { UF } from '../../shared/constants.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { specBounds } from '../../server/match/fields.js';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const TRIBBIE = 'chess_x_hsr_tribbie_one_a';
const ELITE = 'chess_x_hsr_tribbie_one_b';
const TRAIT = 'garrison_x_hsr_tribbie_layer_cap';
const FIREFLY = 'chess_x_hsr_firefly_one_a';
const HUNTERS = B('stellaron_hunters');
// Neutral vanilla operator.
const ALLY = 'chess_char_1_01_a';
const VIRTUOSA = 'chess_char_6_09_a';
const IDS = ['currency-protocol', 'hsr-tribbie', 'hsr-firefly'];
const WALL = 'enemy_tribbie_wall';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode, extraIds = [], version = undefined) {
  const ids = [...IDS, ...extraIds];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-hsr-tribbie-'));
  temp.push(dir);
  const pluginsDir = path.join(dir, 'plugins');
  const pins = {};
  for (const id of ids) {
    const src = path.join(ROOT, 'plugins', id);
    const dst = path.join(pluginsDir, id);
    fs.mkdirSync(dst, { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(src, 'plugin.json'), 'utf8'));
    delete manifest.assets;
    manifest.permissions = manifest.permissions.filter((p) => p !== 'assets.add');
    for (const rel of new Set([
      ...(manifest.data ?? []),
      ...(manifest.operators ?? []),
      ...Object.values(manifest.i18n ?? {}),
      ...Object.values(manifest.entry ?? {}),
    ])) {
      fs.mkdirSync(path.dirname(path.join(dst, rel)), { recursive: true });
      fs.copyFileSync(path.join(src, rel), path.join(dst, rel));
    }
    fs.writeFileSync(path.join(dst, 'plugin.json'), JSON.stringify(manifest));
    if (manifest.class !== 'script') continue;
    const packed = packPlugin(dst);
    assert.ok(packed.wrote, JSON.stringify(packed.build));
    pins[id] = nodeSha256(fs.readFileSync(path.join(dst, 'plugin.lock.json')));
  }
  if (scriptMode === 'trusted')
    fs.writeFileSync(
      path.join(pluginsDir, 'config.json'),
      JSON.stringify({ trusted: pins, classes: { script: true } }),
    );
  const registry = createPluginRegistry(
    {
      publicDir: path.join(ROOT, 'public'),
      dataDir: path.join(ROOT, 'data'),
      packsDir: path.join(dir, 'packs'),
      pluginsDir,
    },
    { scriptMode, scriptHost: '127.0.0.1' },
  );
  const set = buildContentSet({ registry, ids, version });
  assert.deepEqual(set.problems, []);
  return set;
}

before(async () => {
  built = compose('trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  data = new DataSource(
    { enemies: { [WALL]: enemyRec({ key: WALL, hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 }) } },
    new DataSource(built.data),
  );
});

after(() => {
  setGameData(null);
  resetExtensions();
  for (const dir of temp) fs.rmSync(dir, { recursive: true, force: true });
});

const chessUnit = ([uid, chessId, row, col, dir = 'RIGHT']) => ({ kind: 'chess', uid, chessId, row, col, dir });

function battle(units, { partner = null, bonds = {}, ...opts } = {}) {
  const players = [{ playerId: 'p1', seat: 0, units: units.map(chessUnit), bonds }];
  if (partner) players.push({ playerId: 'p2', seat: 1, units: partner.map(chessUnit), bonds: {} });
  const h = makeBattle({ data, stage: flatStage(), players, ...opts });
  h.step(2);
  return h;
}

const cast = (h, tribbie) => {
  tribbie.skill.gainSp(99, 'talent');
  h.step(2);
  assert.equal(tribbie.skill.active, true, 'the skill runs');
};
const hit = (h, source, target, extra = { isAttack: true }) =>
  h.b.dealDamage({ source, target, type: 'phys', amount: 100, ...extra });
function extras(h) {
  const seen = [];
  h.b.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
    if (dmg.tags?.includes('additional')) seen.push({ source, target, dmg, amount: hpRemoved });
  });
  return seen;
}

const idle = (...units) => {
  for (const u of units) u.atkCd = 1e9;
};
const damageBy = (h, source) => {
  const seen = [];
  h.b.on('damageApplied', (ctx) => ctx.source === source && seen.push(ctx));
  return seen;
};
const capOf = (u) => u.buffs.reduce((sum, b) => sum + (b.data?.hsrLayerCap ?? 0), 0);

test('both forms, bonds, trait records and every translation compose', () => {
  const range = [-1, 0, 1].flatMap((r) => [-1, 0, 1, 2].map((c) => [r, c]));
  for (const [id, atk, hp, def, trait, cap] of [
    [TRIBBIE, 330, 1420, 130, TRAIT, 7],
    [ELITE, 410, 1800, 160, TRAIT + '_elite', 14],
  ]) {
    const rec = built.data.chess[id];
    assert.equal(rec.tier, 4);
    assert.equal(rec.position, 'RANGED');
    assert.deepEqual(rec.bonds, [B('follow_up'), B('little_giants')]);
    const { stats } = rec;
    assert.deepEqual([stats.atk, stats.maxHp, stats.def, stats.bat, stats.blockCnt], [atk, hp, def, 1.7, 1]);
    assert.deepEqual(rec.rangeGrid, range);
    assert.deepEqual(rec.garrisonIds, [trait]);
    assert.equal(built.data.garrisons[trait].bb.hsr_layer_cap, cap);
    assert.equal(built.data.garrisons[trait].eventType, 'IN_BATTLE');
    const names = { en: 'Tribbie', ja: 'トリビー', ko: '트리비', 'zh-TW': '緹寶' };
    for (const [lang, name] of Object.entries(names)) {
      const { files } = JSON.parse(
        contentSetFiles(built)
          .get('i18n/' + lang + '.json')
          .body.toString('utf8'),
      );
      const own = files.chess[id];
      assert.equal(own.name, name);
      assert.ok(own.skill.name);
      assert.match(own.skill.desc, /100%.*20%/s);
      assert.match(own.trait.desc, /50%.*50%.*30%.*0\.2/s);
      assert.match(files.garrisons[trait].desc, new RegExp(`\\+${cap}`));
    }
  }
});

test('basic attack: 50% ATK with 50% splash, raised by her own aura', () => {
  const h = battle([['t', TRIBBIE, 10, 5]]);
  const t = h.unit('t');
  const main = h.spawn(WALL, { pos: [10, 7] });
  const side = h.spawn(WALL, { pos: [10, 8] });
  const far = h.spawn(WALL, { pos: [12, 9] });
  const seen = damageBy(h, t);
  h.b.forceAttack(t, [main]);
  h.step(25);
  const on = (e) => seen.find((s) => s.target === e);
  near(on(main).hpRemoved, 330 * 0.5 * 1.3, 'main target', 0.01);
  near(on(side).hpRemoved, 330 * 0.25 * 1.3, 'splash', 0.01);
  assert.equal(on(far), undefined);
  assert.equal(on(main).dmg.type, 'phys');
  assert.deepEqual(h.b.errors, []);
});

test('characters in range deal 30% more damage, once with two copies, and not as True DMG', () => {
  const h = battle(
    [
      ['t', TRIBBIE, 10, 5],
      ['in', ALLY, 9, 5],
      ['out', ALLY, 12, 9],
    ],
    { partner: [['e', ELITE, 10, 4]] },
  );
  const [t, ally, out, e] = ['t', 'in', 'out', 'e'].map((id) => h.unit(id));
  idle(t, ally, out, e);
  const wall = h.spawn(WALL, { pos: [11, 9] });
  near(hit(h, ally, wall), 130, 'in range');
  near(hit(h, ally, wall, { tags: ['dot'] }), 130, 'DoT');
  near(hit(h, out, wall), 100, 'out of range');
  near(hit(h, ally, wall, { type: 'true', fixedTrue: true }), 100, 'fixed True DMG');
  h.b.retreat(e);
  near(hit(h, ally, wall), 130, 'the other copy still covers');
  h.b.relocate(ally, 12, 8);
  h.step(9);
  near(hit(h, ally, wall), 100, 'left the range');
  h.b.moveRedeploy(ally, 9, 6);
  near(hit(h, ally, wall), 130, 'entered by redeploying');
  h.b.loseHp(t, 1e9);
  h.step();
  assert.equal(t.alive, false);
  near(hit(h, ally, wall), 100, 'death');
  h.b.redeploy(t);
  near(hit(h, ally, wall), 130, 'redeploy');
  assert.deepEqual(h.b.errors, []);
});

test('Energy: 0.2 per attack of others in range, 1 per own attack, none over time or during the skill', () => {
  const h = battle(
    [
      ['t', TRIBBIE, 10, 5],
      ['in', ALLY, 10, 6],
      ['out', ALLY, 12, 9],
    ],
    { partner: [['e', ELITE, 9, 5]] },
  );
  const [t, ally, out, e] = ['t', 'in', 'out', 'e'].map((id) => h.unit(id));
  assert.deepEqual([t.skill.spCost, t.skill.maxCharges, t.skill.spType], [50, 1, 'attack']);
  idle(t, ally, out, e);
  h.step(60);
  near(t.skill.sp, 6, 'initial SP, nothing over time');
  const wall = h.spawn(WALL, { pos: [10, 7] });
  const gain = (u) => {
    const before = [t.skill.sp, e.skill.sp];
    h.b.forceAttack(u, [wall]);
    return [t.skill.sp - before[0], e.skill.sp - before[1]];
  };
  const check = (u, a, b, message) => gain(u).forEach((n, i) => near(n, [a, b][i], message));
  check(ally, 0.2, 0.2, 'both copies');
  check(t, 1, 0.2, 'own attack');
  check(out, 0, 0, 'out of range');
  hit(h, ally, wall);
  near(t.skill.sp, 7.2, 'damage alone gives nothing');
  cast(h, t);
  const { sp } = t.skill;
  h.b.forceAttack(ally, [wall]);
  near(t.skill.sp, sp, 'locked during the skill');
  assert.deepEqual(h.b.errors, []);
});

test('the skill waits for an enemy, hits everyone in range once, lasts 12s and cools down for 6s', () => {
  const h = battle([['t', TRIBBIE, 10, 5]]);
  const t = h.unit('t');
  idle(t);
  t.skill.gainSp(99, 'talent');
  h.step(30);
  assert.equal(t.skill.active, false, 'no enemy in range');
  const seen = damageBy(h, t);
  const walls = [
    [10, 7],
    [9, 4],
    [11, 6],
  ].map((pos) => h.spawn(WALL, { pos }));
  h.spawn(WALL, { pos: [12, 9] });
  h.runUntil(() => t.skill.active, 1);
  assert.equal(t.skill.active, true);
  assert.deepEqual(new Set(seen.map((s) => s.target)), new Set(walls));
  assert.equal(seen.length, 3, 'the opening hit has no additional damage');
  for (const s of seen) near(s.hpRemoved, 330 * 1.3, '100% ATK with her aura', 0.01);
  assert.ok(seen.every((s) => s.dmg.isSkill && s.dmg.type === 'phys'));
  h.step(30 * 11);
  assert.equal(t.skill.active, true);
  h.step(45);
  assert.equal(t.skill.active, false);
  t.skill.gainSp(99, 'talent');
  h.step(30 * 5);
  assert.equal(t.skill.active, false, 'cooldown');
  h.step(45);
  assert.equal(t.skill.active, true);
  assert.deepEqual(h.b.errors, []);
});

test('covered characters add 20% of her ATK as fixed True DMG once per attack damage instance', () => {
  const h = battle([
    ['t', TRIBBIE, 10, 5],
    ['in', ALLY, 9, 5],
    ['out', ALLY, 12, 9],
  ]);
  const [t, ally, out] = ['t', 'in', 'out'].map((id) => h.unit(id));
  idle(t, ally, out);
  const wall = h.spawn(WALL, { pos: [10, 6], mods: {} });
  const seen = extras(h);
  hit(h, ally, wall);
  assert.equal(seen.length, 0, 'not before the skill');
  cast(h, t);
  assert.equal(seen.length, 0, 'not on the opening hit');
  h.b.addBuff(wall, { key: 'test:frail', mods: { dmgTakenMul: 2 } });
  const before = t.stats.dmg;
  hit(h, ally, wall);
  assert.equal(seen.length, 1, 'does not trigger itself');
  near(seen[0].amount, 66, 'ignores the aura and Vulnerability');
  near(t.stats.dmg - before, 66, 'credited to Tribbie');
  assert.equal(seen[0].source, t);
  assert.equal(seen[0].dmg.type, 'true');
  assert.ok(!seen[0].dmg.isAttack && !seen[0].dmg.isSkill);
  hit(h, ally, wall, { isSkill: true });
  hit(h, t, wall);
  assert.equal(seen.length, 3, 'skill damage and her own attacks');
  hit(h, ally, wall, { tags: ['dot'] });
  hit(h, ally, wall, { type: 'true' });
  hit(h, ally, wall, {});
  hit(h, out, wall);
  hit(h, wall, ally);
  assert.equal(seen.length, 3, 'DoT, True DMG, plain damage, outsiders and enemies add nothing');
  const weak = h.spawn(WALL, { pos: [10, 6] });
  hit(h, ally, weak, { isAttack: true, amount: 2e6 });
  assert.equal(weak.alive, false);
  assert.equal(seen.length, 3, 'nothing on a dead target');
  h.b.retreat(t);
  hit(h, ally, wall);
  h.b.redeploy(t);
  hit(h, ally, wall);
  assert.equal(seen.length, 3, 'the skill does not survive a redeploy');
  idle(t);
  cast(h, t);
  hit(h, ally, wall);
  assert.equal(seen.length, 4);
  h.step(30 * 13);
  hit(h, ally, wall);
  assert.equal(seen.length, 4, 'ends with the skill');
  assert.deepEqual(h.b.errors, []);
});

test("the strongest covering copy of two players adds the damage, also on the other's opening hit", () => {
  const h = battle(
    [
      ['t', TRIBBIE, 10, 5],
      ['a', ALLY, 10, 6],
    ],
    { partner: [['e', ELITE, 9, 6]] },
  );
  const [t, a, e] = ['t', 'a', 'e'].map((id) => h.unit(id));
  idle(t, a, e);
  const wall = h.spawn(WALL, { pos: [10, 7] });
  const seen = extras(h);
  cast(h, t);
  cast(h, e);
  assert.deepEqual(
    seen.map((s) => s.source),
    [t],
    'the elite opening hit',
  );
  hit(h, a, wall);
  assert.equal(seen.length, 2);
  assert.equal(seen[1].source, e);
  near(seen[1].amount, 82, 'elite value');
  h.b.retreat(e);
  hit(h, a, wall);
  assert.equal(seen[2].source, t, 'falls back to the other copy');
  assert.deepEqual(h.b.errors, []);
});

test('trait: +7 / +14 on the four adjacent tiles, any owner, live and additive over copies', () => {
  const h = battle(
    [
      ['t', TRIBBIE, 10, 5],
      ['up', ALLY, 9, 5],
      ['diag', ALLY, 9, 6],
      ['two', ALLY, 10, 3],
    ],
    {
      partner: [
        ['p', ALLY, 10, 6],
        ['e', ELITE, 10, 7],
      ],
    },
  );
  const caps = () => ['t', 'up', 'diag', 'two', 'p', 'e'].map((id) => capOf(h.unit(id)));
  assert.deepEqual(caps(), [0, 7, 0, 0, 21, 0]);
  h.b.relocate(h.unit('up'), 12, 5);
  h.b.relocate(h.unit('two'), 10, 4);
  h.step(9);
  assert.deepEqual(caps(), [0, 0, 0, 7, 21, 0]);
  h.b.retreat(h.unit('e'));
  assert.deepEqual(caps().slice(0, 5), [0, 0, 0, 7, 7]);
  h.b.loseHp(h.unit('t'), 1e9);
  h.step();
  assert.deepEqual(caps().slice(1, 5), [0, 0, 0, 0]);
  h.b.redeploy(h.unit('t'));
  assert.deepEqual(caps().slice(1, 5), [0, 0, 7, 7]);
  assert.deepEqual(h.b.errors, []);
});

test('the trait raises the one cap Virtuosa shares over all bonds, also when her highest bond changes', () => {
  const bond = (layers) => ({ count: 3, active: true, tier: 1, layers });
  for (const [tribbie, cap] of [
    [TRIBBIE, 17],
    [ELITE, 24],
  ]) {
    const h = battle(
      [
        ['v', VIRTUOSA, 10, 4],
        ['t', tribbie, 10, 5],
      ],
      { bonds: { yanShip: bond(20), steadShip: bond(15) } },
    );
    const v = h.unit('v');
    // Two operators in her row: +2 for each skill.
    const casts = (n) => {
      for (let i = 0; i < n; i++) h.b.emit('skillStart', { unit: v, skill: v.skill, reason: 'test' });
    };
    const gains = () => ({ ...h.result().perPlayer.p1.layerGains });
    casts(3);
    assert.deepEqual(gains(), { yanShip: 6 });
    h.b.addLayers('p1', 'steadShip', 30, 'test');
    casts(3);
    assert.deepEqual(gains(), { yanShip: 6, steadShip: 30 + 6 }, 'past the plain cap of 10');
    h.b.retreat(h.unit('t'));
    casts(3);
    assert.deepEqual(gains(), { yanShip: 6, steadShip: 30 + 6 }, 'the plain cap again without Tribbie');
    h.b.redeploy(h.unit('t'));
    casts(20);
    assert.deepEqual(gains(), { yanShip: 6, steadShip: 30 + cap - 6 }, 'one raised cap in all');
    assert.deepEqual(h.b.errors, []);
  }
});

test("Firefly's own layer trait reaches the raised cap and stops there", () => {
  for (const [tribbie, extra] of [
    [null, 0],
    [TRIBBIE, 7],
    [ELITE, 14],
  ]) {
    const units = [['f', FIREFLY, 10, 5]];
    if (tribbie) units.push(['t', tribbie, 10, 4]);
    const h = battle(units);
    const f = h.unit('f');
    idle(...h.allies());
    const bonds = h.b.getPlayer(f.ownerId).bonds;
    bonds[HUNTERS] = { ...bonds[HUNTERS], active: true, layers: 0 };
    // One Break each: Firefly's trait gives 1 layer, at most 4 per battle.
    const breaks = (n) => {
      for (let i = 0; i < n; i++) {
        const wall = h.spawn(WALL, { pos: [10, 6] });
        wall.toughnessMax = 1;
        wall.toughness = 1;
        h.b.forceAttack(f, [wall]);
        h.step(3);
        assert.equal(wall.toughnessRecovering, true, 'broken');
        h.b.dealDamage({ source: null, target: wall, type: 'true', amount: 1e9 });
        h.step();
      }
    };
    breaks(5 + extra);
    assert.equal(bonds[HUNTERS].layers, 4 + extra);
    if (tribbie) {
      h.b.retreat(h.unit('t'));
      breaks(1);
      assert.equal(bonds[HUNTERS].layers, 4 + extra, 'layers stay, no new ones without her');
      h.b.redeploy(h.unit('t'));
      breaks(1);
      assert.equal(bonds[HUNTERS].layers, 4 + extra, 'a redeploy gives no second allowance');
    }
    assert.deepEqual(h.b.errors, []);
  }
});

test('the server allows the raised caps in a battle report', () => {
  const allow = (id) => {
    const bonds = { [HUNTERS]: { active: true, tier: 1, layers: 0 } };
    const units = [chessUnit(['t', id, 10, 5])];
    const gd = {
      chess: (key) => built.data.chess[key],
      garrison: (key) => built.data.garrisons[key],
      bond: (key) => built.data.bonds[key],
    };
    const spec = { spawns: [], players: [{ playerId: 'p1', units, bonds }] };
    return specBounds(spec, gd).players.get('p1').layerAllow.get(HUNTERS);
  };
  assert.deepEqual([allow(TRIBBIE), allow(ELITE)], [28, 56]);
});

test('a crowded battle of ten minutes with several copies stays far inside the script budget', () => {
  const h = battle(
    [
      ['t', TRIBBIE, 10, 5],
      ['e', ELITE, 10, 6],
      ...[9, 11].flatMap((row) => [4, 5, 6, 7].map((col) => [`${row}-${col}`, ALLY, row, col])),
    ],
    {
      partner: [
        ['t2', TRIBBIE, 10, 4],
        ['e2', ELITE, 10, 7],
      ],
      timeLimit: 610,
    },
  );
  const walls = [5, 6, 7].map((col) => h.spawn(WALL, { pos: [col === 6 ? 10 : 11, col] }));
  const seen = extras(h);
  for (let i = 0; i < 600; i++) {
    h.step(30);
    for (const wall of walls) wall.hp = wall.s.maxHp;
    for (const wall of walls) for (let n = 0; n < 4; n++) hit(h, h.unit('9-5'), wall, { isAttack: true, amount: 1 });
  }
  assert.ok(h.unit('t').skill.activations >= 5);
  assert.ok(seen.length > 1000, 'the additional damage ran');
  assert.ok(budgetUsed(h.b, 'hsr-tribbie') < 1500, `${budgetUsed(h.b, 'hsr-tribbie')} actions`);
  near(hit(h, h.unit('9-5'), walls[0]), 130, 'the aura still works');
  assert.deepEqual(h.b.errors, []);
});

test('Tribbie loads and casts in the SES sandbox', async (t) => {
  const set = compose('sandbox');
  const served = contentSetFiles(set);
  const loaded = await loadContentSet(set.cs, {
    fetch: async (url) => {
      const body = url.startsWith('/cs/')
        ? served.get(url.split('/').slice(3).join('/'))?.body
        : fs.readFileSync(path.join(ROOT, url.split('?')[0].replace(/^\//, '')));
      return { ok: !!body, arrayBuffer: async () => new Uint8Array(body).buffer };
    },
    retryDelays: [],
  });
  assert.equal(loaded.canSim, true);
  const host = new WorkerSimHost({
    loadTimeoutMs: WORKER_LOAD_MS,
    workerFactory: () => {
      const worker = new Worker(new URL('../helpers/simWorkerNode.mjs', import.meta.url));
      const port = { postMessage: (m) => worker.postMessage(m), terminate: () => worker.terminate() };
      worker.on('message', (message) => port.onmessage?.({ data: message }));
      worker.on('error', (e) => port.onerror?.(e));
      return port;
    },
  });
  t.after(() => host.stop());
  await host.load(set.cs, {
    cs: set.cs,
    data: Object.fromEntries(loaded.values),
    bounds: loaded.bounds,
    scripts: loaded.scripts,
    hashInput: set.index,
  });
  await host.start({
    v: 1,
    seed: 7,
    kind: 'normal',
    fieldId: 'n:p1',
    battleId: 'tribbie-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 130,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [
          ['t', TRIBBIE, 9, 8],
          ['e', ELITE, 9, 7],
        ].map((unit, i) => ({ ...chessUnit(unit), uid: i + 1 })),
        bonds: {},
      },
    ],
    routes: [{ start: [9, 10], end: [9, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 60, interval: 2, routeIndex: 0 }],
  });
  const casts = new Set();
  for (let i = 0; i < 120 && !casts.has(2); i++) {
    const { snap } = await host.step(30);
    for (const row of snap.units) if (row[7] & UF.SKILL) casts.add(row[0]);
  }
  assert.ok(casts.has(2), 'timed skills start in the sandbox');
});
