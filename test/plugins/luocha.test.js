// Luocha, composed with the shared bonds and without media.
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
import { loadScripts } from '../../shared/plugins/scriptLoad.js';
import { installOfficialBounds } from '../../shared/plugins/officialBounds.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { chessRec, enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const chess = (form = 'a') => `chess_x_hsr_luocha_one_${form}`;
const IDS = ['currency-protocol', 'hsr-luocha'];
const HEAL = B('healing');
const TRAVELERS = B('stellar_travelers');
const WALL = 'enemy_luocha_wall';
const DUMMY = 'chess_luocha_dummy_a';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const ids = IDS;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-luocha-'));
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
  const set = buildContentSet({ registry, ids });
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
    {
      enemies: { [WALL]: enemyRec({ key: WALL, hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 }) },
      chess: { [DUMMY]: chessRec({ id: DUMMY, bonds: [HEAL, TRAVELERS], stats: { maxHp: 1300, def: 0, atk: 100 } }) },
    },
    new DataSource(built.data),
  );
});

after(() => {
  setGameData(null);
  resetExtensions();
  for (const dir of temp) fs.rmSync(dir, { recursive: true, force: true });
});

/** `units`: [uid, row, col, form, dir]. Only 'b' and 'c' are Luocha, the others are plain operators with his bonds. */
const player = (playerId, seat, units, bonds = {}) => ({
  playerId,
  seat,
  bonds,
  units: units.map(([uid, row, col, form = 'a', dir = 'RIGHT']) => ({
    kind: 'chess',
    uid,
    chessId: ['b', 'c', 1, 2, 3].includes(uid) ? chess(form) : DUMMY,
    row,
    col,
    dir,
  })),
});

/** Nobody acts on their own; `rest: false` keeps the automatic actions. */
function battle(units, { bonds, players, rest = true } = {}) {
  const h = makeBattle({ data, stage: flatStage(), players: players ?? [player('p1', 0, units, bonds)] });
  h.step();
  if (rest)
    for (const u of h.b.allyUnits) {
      u.skill.setSpTotal(0);
      h.b.addBuff(u, { key: 'test-idle', debuff: false, flags: { disarm: true, noSp: true } });
    }
  return h;
}
const hit = (h, target, amount, extra) =>
  h.b.dealDamage({ source: null, target, type: 'phys', calculation: 'resolved', amount, ...extra });
const cast = (unit) => unit.skill.activate('test', { extra: true });
/** Runs `fn` and returns the heals Luocha gave: [uid, amount]. */
function healsOf(h, unit, fn) {
  const out = [];
  const on = ({ source, target, amount }) => source === unit && out.push([target.uid, Math.round(amount * 1e6) / 1e6]);
  h.b.on('heal', on);
  fn();
  h.b.off('heal', on);
  return out;
}
const active = (layers = 0) => ({ active: true, tier: 1, count: 2, layers });

test('both forms carry the archive values, bonds, traits and complete translations', () => {
  const files = contentSetFiles(built);
  const text = (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')).files;
  const range = '-1,0 -1,1 -1,2 -1,3 0,0 0,1 0,2 0,3 1,0 1,1 1,2 1,3';
  for (const [form, hp, atk, def, gain, cap] of [
    ['a', 1300, 300, 100, 1, 6],
    ['b', 1640, 370, 125, 2, 12],
  ]) {
    const rec = built.data.chess[chess(form)];
    assert.deepEqual(
      [rec.tier, rec.position, rec.stats.maxHp, rec.stats.atk, rec.stats.def, rec.stats.bat, rec.stats.blockCnt],
      [3, 'RANGED', hp, atk, def, 2, 1],
    );
    assert.deepEqual(rec.bonds, [HEAL, TRAVELERS]);
    assert.equal(rec.rangeGrid.map(String).sort().join(' '), range.split(' ').sort().join(' '));
    assert.equal(rec.garrisonIds.length, 1);
    const gid = rec.garrisonIds[0];
    assert.ok(built.data.garrisons[gid].desc.includes(`层数+${gain}（每回合至多叠加${cap}层）`));
    for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
      const own = text(lang);
      const c = own.chess[chess(form)];
      assert.ok(c.name && c.skill.name, lang);
      for (const n of ['10%', '0.4']) assert.ok(c.skill.desc.includes(n), `${lang} ${n}`);
      for (const n of ['50%', '100%', '10']) assert.ok(c.trait.desc.includes(n), `${lang} ${n}`);
      for (const n of [`+${gain}`, String(cap)]) assert.ok(own.garrisons[gid].desc.includes(n), `${lang} ${n}`);
    }
  }
});

test('the basic heals the lowest HP percentage in range for 50% ATK', () => {
  for (const form of ['a', 'b']) {
    const h = battle([['b', 10, 4, form], ['x', 10, 5], ['y', 10, 7], ['far', 10, 8]]); // prettier-ignore
    const [b, x, y, far] = ['b', 'x', 'y', 'far'].map((id) => h.unit(id));
    x.hp -= 200;
    y.hp -= 400;
    far.hp -= 600;
    assert.deepEqual(healsOf(h, b, () => h.b.forceAttack(b)), [['y', b.s.atk * 0.5]]); // prettier-ignore
    assert.deepEqual(h.b.errors, []);
  }
});

test('the talent heals 100% ATK below 50% HP, removes one debuff and gives 10 SP, once per battle', () => {
  for (const form of ['a', 'b']) {
    const h = battle([['b', 10, 4, form], ['x', 10, 5], ['y', 10, 6]]); // prettier-ignore
    const [b, x, y] = ['b', 'x', 'y'].map((id) => h.unit(id));
    h.b.removeBuff(b, 'test-idle');
    b.skill.setSpTotal(0);
    const foe = h.spawn(WALL);
    h.b.addBuff(x, { key: 'old', source: foe, mods: { atkPct: -0.1 } });
    h.b.addBuff(x, { key: 'new', source: foe, mods: { defPct: -0.1 } });
    h.b.addBuff(x, { key: 'harmless', source: foe, debuff: false });
    h.b.addBuff(x, { key: 'blessing', source: b, mods: { atkPct: 0.1 } });
    const max = x.s.maxHp;
    assert.deepEqual(healsOf(h, b, () => hit(h, x, max / 2)), [], 'exactly 50% is not below'); // prettier-ignore
    assert.deepEqual(
      healsOf(h, b, () => hit(h, x, 1)),
      [['x', b.s.atk]],
    );
    near(x.hp, max / 2 - 1 + b.s.atk, 'healed');
    const left = ['old', 'new', 'harmless', 'blessing'].map((key) => !!x.findBuff(key));
    assert.deepEqual(left, [true, false, true, true], 'only the latest debuff');
    near(b.skill.sp, 10, 'SP');
    assert.deepEqual(healsOf(h, b, () => hit(h, y, 1000)), [], 'one trigger for the whole team'); // prettier-ignore
    assert.deepEqual(
      healsOf(h, b, () => hit(h, x, 800)),
      [],
    );
    assert.deepEqual(h.b.errors, []);
  }
});

test('the talent resets with his cast, covers himself and HP loss, and needs range', () => {
  const h = battle([['b', 10, 4], ['x', 10, 5], ['far', 10, 8]]); // prettier-ignore
  const [b, x, far] = ['b', 'x', 'far'].map((id) => h.unit(id));
  assert.deepEqual(healsOf(h, b, () => hit(h, far, 1000)), [], 'out of range'); // prettier-ignore
  assert.deepEqual(
    healsOf(h, b, () => h.b.dealHPLose({ source: null, target: b, amount: 700 })),
    [['b', 300]],
  );
  hit(h, x, 1000);
  near(x.hp, 300, 'spent');
  assert.equal(cast(b), true);
  near(x.hp, 300, 'the reset alone does nothing');
  assert.deepEqual(healsOf(h, b, () => hit(h, x, 10)), [['x', 300]], 'a further loss below 50%'); // prettier-ignore
  assert.deepEqual(
    healsOf(h, b, () => hit(h, x, 400)),
    [],
  );
  b.skill.stop();
  assert.equal(cast(b), true);
  assert.equal(cast(b), false, 'no cast while it runs');
  assert.deepEqual(
    healsOf(h, b, () => hit(h, x, 10)),
    [['x', 300]],
  );
  assert.deepEqual(h.b.errors, []);
});

test('statuses and DoT count as debuffs, and a DoT tick can start the rescue that removes it', () => {
  for (const status of ['stun', 'cold']) {
    const h = battle([['b', 10, 4], ['x', 10, 5]]); // prettier-ignore
    const x = h.unit('x');
    h.b.applyStatus(x, status, { source: h.spawn(WALL), duration: 9 });
    assert.ok(x.findBuff(status), status);
    hit(h, x, 800);
    assert.equal(x.findBuff(status), null, status);
  }
  const h = battle([['b', 10, 4], ['x', 10, 5]]); // prettier-ignore
  const x = h.unit('x');
  h.b.addBuff(x, {
    key: 'test-dot',
    tags: ['dot'],
    interval: 1,
    onTick: ({ battle: b, unit }) => b.dealHPLose({ source: null, target: unit, amount: 100 }),
  });
  assert.ok(x.buffs.some((b) => b.tags.includes('dot')));
  x.hp = 660;
  h.run(1.5);
  assert.ok(!x.buffs.some((b) => b.tags.includes('dot')), 'removed by its own tick');
  assert.ok(x.hp > 800);
  assert.deepEqual(h.b.errors, []);
});

test('a lethal hit is not prevented and does not use up the talent', () => {
  const h = battle([['b', 10, 4], ['x', 10, 5], ['y', 10, 6]]); // prettier-ignore
  const [b, x, y] = ['b', 'x', 'y'].map((id) => h.unit(id));
  assert.deepEqual(healsOf(h, b, () => hit(h, x, 1e5)), []); // prettier-ignore
  assert.equal(x.alive, false);
  assert.deepEqual(healsOf(h, b, () => hit(h, y, 700)), [['y', 300]]); // prettier-ignore
});

test('the talent stays spent after a redeployment and pauses while he is gone', () => {
  for (const leave of ['kill', 'retreat']) {
    const h = battle([['b', 10, 4], ['x', 10, 5], ['y', 10, 6]]); // prettier-ignore
    const [b, x, y] = ['b', 'x', 'y'].map((id) => h.unit(id));
    const go = () => (leave === 'kill' ? hit(h, b, 1e6) : h.b.retreat(b));
    go();
    assert.deepEqual(healsOf(h, b, () => hit(h, x, 700)), [], 'off the field'); // prettier-ignore
    assert.ok(h.b.redeploy(b, { free: true }));
    assert.deepEqual(healsOf(h, b, () => hit(h, x, 10)), [['x', 300]]); // prettier-ignore
    go();
    assert.ok(h.b.redeploy(b, { free: true }));
    assert.deepEqual(healsOf(h, b, () => hit(h, y, 700)), [], 'still spent'); // prettier-ignore
    assert.equal(cast(b), true);
    assert.deepEqual(healsOf(h, b, () => hit(h, y, 10)), [['y', 300]]); // prettier-ignore
    assert.deepEqual(h.b.errors, []);
  }
});

test('during the skill an attack heals the attacker for 10% ATK, once per attack and per 0.4s', () => {
  for (const form of ['a', 'b']) {
    const h = battle([['b', 10, 4, form], ['x', 10, 5], ['y', 10, 6], ['far', 10, 8]]); // prettier-ignore
    const [b, x, y, far] = ['b', 'x', 'y', 'far'].map((id) => h.unit(id));
    const amount = Math.round(b.s.atk * 0.1 * 1e6) / 1e6;
    const walls = [1, 2, 3].map(() => h.spawn(WALL));
    const attack = (u, targets = walls.slice(0, 1)) => healsOf(h, b, () => h.b.forceAttack(u, targets));
    assert.deepEqual(attack(x), [], 'skill off');
    cast(b);
    x.hp -= 200;
    const hp = x.hp;
    assert.deepEqual(attack(x, walls), [['x', amount]], 'three targets, one trigger');
    near(x.hp, hp + amount, 'HP');
    assert.deepEqual(attack(x), [], 'limited');
    assert.deepEqual(attack(y), [['y', amount]], 'a limit for each character');
    assert.deepEqual(attack(far), [], 'out of range');
    h.run(0.35);
    assert.deepEqual(attack(x), [], 'before 0.4s');
    h.run(0.1);
    assert.deepEqual(attack(x), [['x', amount]], 'after 0.4s');
    h.run(16);
    assert.equal(b.skill.active, false);
    assert.deepEqual(attack(x), [], 'skill over');
    assert.deepEqual(h.b.errors, []);
  }
});

test('the skill effect ends when he leaves and works again after a redeployment', () => {
  const h = battle([['b', 10, 4], ['x', 10, 5]]); // prettier-ignore
  const [b, x] = ['b', 'x'].map((id) => h.unit(id));
  const wall = h.spawn(WALL);
  const attack = () => healsOf(h, b, () => h.b.forceAttack(x, [wall]));
  cast(b);
  h.b.retreat(b);
  assert.deepEqual(attack(), []);
  assert.ok(h.b.redeploy(b, { free: true }));
  assert.deepEqual(attack(), [], 'the skill does not run on');
  assert.equal(cast(b), true);
  assert.deepEqual(attack(), [['x', 30]]);
  assert.deepEqual(h.b.errors, []);
});

test('the skill costs 26 SP, starts at 10, waits for an injured ally and lasts 16s with a 10s cooldown', () => {
  const h = battle([['b', 10, 4], ['x', 10, 5]], { rest: false }); // prettier-ignore
  const [b, x] = ['b', 'x'].map((id) => h.unit(id));
  near(b.skill.sp, 10, 'initial SP', 0.1);
  assert.equal(b.skill.spCost, 26);
  for (const u of [b, x]) h.b.addBuff(u, { key: 'test-disarm', debuff: false, flags: { disarm: true } });
  h.b.addBuff(x, { key: 'test-silence', debuff: false, flags: { silence: true } });
  h.run(20);
  assert.equal(h.hooksOf('skillStart').length, 0, 'nobody is injured');
  x.hp -= 100;
  h.step(2);
  assert.equal(b.skill.active, true);
  h.run(15.8);
  assert.equal(b.skill.active, true);
  h.run(0.4);
  assert.equal(b.skill.active, false);
  near(b.skill.cooldownUntil - h.b.time, 10, 'cooldown', 0.3);
  assert.deepEqual(h.b.errors, []);
});

test('the operator in front at battle start gains layers on every cast, up to 6 or 12 per bond', () => {
  for (const [form, gain, cap] of [
    ['a', 1, 6],
    ['b', 2, 12],
  ])
    for (const [dir, row, col] of [
      ['RIGHT', 10, 6],
      ['UP', 11, 5],
    ]) {
      const h = battle([['b', 10, 5, form, dir], ['front', row, col], ['back', 10, 4]], {
        bonds: { [HEAL]: active(10), [TRAVELERS]: { ...active(3), active: false } },
      }); // prettier-ignore
      const [b, front, back] = ['b', 'front', 'back'].map((id) => h.unit(id));
      const layers = (id = HEAL) => h.b.getPlayer('p1').bonds[id].layers;
      const recast = (u) => (u.skill.stop(), assert.equal(cast(u), true));
      recast(b);
      recast(back);
      assert.equal(layers(), 10, 'only the holder');
      recast(front);
      assert.equal(layers(), 10 + gain, `${form} ${dir}`);
      // The trait survives Luocha, and the cap survives the holder's redeployment.
      h.b.retreat(b);
      recast(front);
      assert.equal(layers(), 10 + gain * 2);
      h.b.retreat(front);
      assert.ok(h.b.redeploy(front, { free: true }));
      for (let i = 0; i < 8; i++) recast(front);
      assert.equal(layers(), 10 + cap, 'cap');
      assert.equal(layers(TRAVELERS), 3, 'an inactive bond gains nothing');
      h.b.getPlayer('p1').bonds[TRAVELERS].active = true;
      recast(front);
      assert.equal(layers(TRAVELERS), 3 + gain, 'a cap for each bond');
      assert.deepEqual(h.b.errors, []);
    }
});

test('nobody receives the trait later when the front tile was empty at battle start', () => {
  const h = battle([['b', 10, 4], ['x', 10, 6]], { bonds: { [HEAL]: active() } }); // prettier-ignore
  const [b, x] = ['b', 'x'].map((id) => h.unit(id));
  h.b.retreat(b);
  assert.ok(h.b.redeploy(b, { free: true }));
  cast(b);
  cast(x);
  assert.equal(h.b.getPlayer('p1').bonds[HEAL].layers, 0);
});

test("two players' copies keep their own rescue, 0.4s limits and trait caps", () => {
  const h = battle(null, {
    players: [
      player('p1', 0, [['b', 10, 4], ['x', 10, 5]], { [HEAL]: active() }), // prettier-ignore
      player('p2', 1, [['c', 10, 6, 'b', 'LEFT']], { [HEAL]: active() }),
    ],
  });
  const [b, x, c] = ['b', 'x', 'c'].map((id) => h.unit(id));
  const all = (fn) => {
    const heals = [];
    const on = (ctx) => heals.push(ctx.source.uid);
    h.b.on('heal', on);
    fn();
    h.b.off('heal', on);
    return heals;
  };
  const max = x.s.maxHp;
  x.hp = max * 0.6;
  assert.deepEqual(all(() => hit(h, x, max * 0.2)), ['b'], 'the first heal lifts it above 50% again'); // prettier-ignore
  x.hp = max * 0.6;
  assert.deepEqual(all(() => hit(h, x, max * 0.2)), ['c']); // prettier-ignore
  cast(b);
  cast(c);
  const attack = all(() => h.b.forceAttack(x, [h.spawn(WALL)]));
  assert.deepEqual(attack.sort(), ['b', 'c']);
  const of = (id) => h.b.getPlayer(id).bonds[HEAL].layers;
  assert.deepEqual([of('p1'), of('p2')], [0, 0]);
  for (let i = 0; i < 20; i++) {
    x.skill.stop();
    cast(x);
  }
  assert.deepEqual([of('p1'), of('p2')], [18, 0], "both traits (6 + 12) feed the holder's own player");
  assert.deepEqual(h.b.errors, []);
});

test('the kit loads and heals in the SES sandbox worker', async (t) => {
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
    battleId: 'luocha-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [
      player(
        'p1',
        0,
        [
          [1, 9, 5],
          [2, 9, 4, 'a', 'UP'],
          [3, 10, 4],
        ],
        { [HEAL]: { active: true, tier: 1, count: 2, layers: 0 } },
      ),
    ],
    routes: [{ start: [9, 8], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1046_agent', count: 4, interval: 1, routeIndex: 0 }],
  });
  const events = [];
  for (let i = 0; i < 40; i++) {
    await host.step(30);
    events.push(...host.battle.drainEvents());
  }
  assert.ok(events.some((e) => e[0] === 'heal'));
  assert.ok(events.some((e) => e[0] === 'skill' && e[2] === 1));
  assert.ok(events.some((e) => e[0] === 'layer' && e[2] === HEAL && e[3] === 1));
});
