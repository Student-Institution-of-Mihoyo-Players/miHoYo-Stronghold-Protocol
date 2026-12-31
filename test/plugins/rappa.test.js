// Rappa: basics, enhanced attacks, Break talent, sale trait. Composed without media.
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
import { UF } from '../../shared/constants.js';
import { officialModeId } from '../../shared/versions.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { makeMatch } from '../match/harness.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const N = 'chess_x_hsr_rappa_one_a';
const E = 'chess_x_hsr_rappa_one_b';
const IDS = ['currency-protocol', 'hsr-rappa', 'hsr-firefly'];
const FIREFLY = 'chess_x_hsr_firefly_one_a';
const SOLD = 'garrison_x_hsr_rappa_sold';
const WALL = 'enemy_rappa_wall';
const FLYER = 'enemy_rappa_flyer';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const ids = IDS;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-hsr-rappa-'));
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
  const wall = { hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 };
  data = new DataSource(
    {
      enemies: {
        [WALL]: enemyRec({ key: WALL, ...wall }),
        [FLYER]: enemyRec({ key: FLYER, ...wall, motion: 'FLY' }),
      },
    },
    new DataSource(built.data),
  );
});

after(() => {
  setGameData(null);
  resetExtensions();
  for (const dir of temp) fs.rmSync(dir, { recursive: true, force: true });
});

const place = (uid, col, extra = {}) => ({ kind: 'chess', uid, chessId: N, row: 10, col, dir: 'RIGHT', ...extra });

function battle(units, opts = {}) {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: [{ playerId: 'p1', seat: 0, units, bonds: {} }],
    timeLimit: 300,
    ...opts,
  });
  h.step();
  return h;
}

const cut = (h, foe, amount, extra) => h.b.reduceToughness(h.unit('ally') ?? h.unit('r'), foe, amount, extra);

/** [target, tag or kind, amount] of everything she deals. */
function hitsOf(h, r) {
  const seen = [];
  h.b.on('damageApplied', (c) => {
    if ((c.source ?? c.credit) === r)
      seen.push([c.target, c.dmg.tags?.[0] ?? (c.dmg.isSkill ? 'skill' : 'basic'), c.hpRemoved]);
  });
  return seen;
}

const fill = (r) => r.skill.gainSp(99, 'talent');

test('both forms compose with the archive numbers, bonds, trait and every language', () => {
  for (const [id, hp, atk, def] of [
    [N, 1500, 480, 200],
    [E, 1900, 600, 250],
  ]) {
    const rec = built.data.chess[id];
    assert.deepEqual([rec.tier, rec.position, rec.dmgType, rec.attackKind], [3, 'MELEE', 'phys', 'melee']);
    assert.equal(new Set(rec.rangeGrid.map(String)).size, 9);
    assert.ok(rec.rangeGrid.every(([r, c]) => Math.abs(r) <= 1 && Math.abs(c) <= 1));
    const s = rec.stats;
    assert.deepEqual([s.maxHp, s.atk, s.def, s.bat, s.blockCnt], [hp, atk, def, 1.1, 0]);
    assert.deepEqual(rec.bonds, [B('break'), B('girls_band')]);
    assert.deepEqual(rec.garrisonIds, [SOLD]);
    for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
      const { files } = JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8'));
      const own = files.chess[id];
      assert.ok(own.name && own.skill.name && own.trait.desc && files.garrisons[SOLD].desc, `${lang} ${id}`);
      for (const n of ['50%', '50', '3']) assert.ok(own.skill.desc.includes(n), `${lang} ${n}`);
    }
  }
});

test('basics deal 50% ATK, half of it within one tile, and 5 Toughness Reduction each', () => {
  for (const [chessId, atk] of [
    [N, 480],
    [E, 600],
  ]) {
    const h = battle([place('r', 4, { chessId })]);
    const r = h.unit('r');
    const main = h.spawn(WALL, { pos: [10, 5] });
    const splashed = h.spawn(WALL, { pos: [10, 6] });
    const far = h.spawn(WALL, { pos: [10, 7] });
    const flyer = h.spawn(FLYER, { pos: [10, 5] });
    const hits = hitsOf(h, r);
    h.runUntil(() => hits.length > 0, 3);
    assert.deepEqual(
      hits.map((x) => [x[0], x[1]]),
      [
        [main, 'basic'],
        [splashed, 'basic'],
      ],
    );
    near(hits[0][2], atk * 0.5, 'main', 0.01);
    near(hits[1][2], atk * 0.25, 'splash', 0.01);
    assert.deepEqual(
      [main, splashed, far, flyer].map((e) => e.toughness),
      [995, 995, 1000, 1000],
    );
    assert.equal(main.blockedBy ?? null, null, 'block 0');
    assert.deepEqual(h.b.errors, []);
  }
});

test('three enhanced attacks hit all ground enemies in range, then a 10s cooldown', () => {
  const h = battle([place('r', 4)]);
  const r = h.unit('r');
  near(r.skill.spTotal, 10, 'initial SP', 0.1);
  assert.equal(r.skill.spCost, 30);
  const inside = [
    [10, 4],
    [10, 5],
    [10, 3],
    [9, 4],
    [11, 5],
  ].map((pos) => h.spawn(WALL, { pos }));
  const outside = [h.spawn(WALL, { pos: [10, 6] }), h.spawn(FLYER, { pos: [10, 5] })];
  fill(r);
  const hits = hitsOf(h, r);
  h.runUntil(() => r.skill.active, 3);
  h.runUntil(() => !r.skill.active, 5);
  const end = h.b.time;
  assert.equal(hits.length, 15);
  for (const foe of inside) {
    const own = hits.filter((x) => x[0] === foe);
    assert.equal(own.length, 3);
    for (const x of own) {
      assert.equal(x[1], 'skill');
      near(x[2], 240, 'enhanced hit', 0.01);
    }
    near(foe.toughness, 850, 'three times 50');
    assert.equal(foe.findBuff('palsy').stacks, 3);
  }
  for (const foe of outside) assert.deepEqual([foe.toughness, foe.findBuff('palsy') ?? null], [1000, null]);
  fill(r);
  h.runUntil(() => r.skill.active, 15);
  assert.ok(h.b.time - end >= 9.99 && h.b.time - end < 11.2, `cooldown ${h.b.time - end}`);
  assert.deepEqual(h.b.errors, []);
});

test('broken enemies take 50% Super Break from the enhanced attacks only', () => {
  const h = battle([place('r', 4)]);
  const r = h.unit('r');
  const foe = h.spawn(WALL, { pos: [10, 5] });
  h.step();
  foe.toughness = 0;
  foe.toughnessRecovering = true;
  foe.toughnessMax = 1e9;
  const hits = hitsOf(h, r);
  h.run(1.5);
  assert.ok(hits.length && hits.every((x) => x[1] === 'basic'));
  fill(r);
  h.runUntil(() => r.skill.active, 3);
  h.runUntil(() => !r.skill.active, 5);
  const sup = hits.filter((x) => x[1] === 'hsr:superBreak');
  assert.equal(sup.length, 3);
  // 6 x 50 Toughness Reduction x 50%
  for (const x of sup) near(x[2], 150, 'Super Break', 0.01);
});

test('a Break in range by anyone gives 3 Energy and +10% to the next cast, without a limit', () => {
  const h = battle([place('r', 4), place('ally', 0)]);
  const r = h.unit('r');
  const [a, b] = [h.spawn(WALL, { pos: [10, 5] }), h.spawn(FLYER, { pos: [9, 5] })];
  const far = h.spawn(WALL, { pos: [10, 8] });
  const before = r.skill.spTotal;
  cut(h, a, 500);
  near(r.skill.spTotal, before, 'no Break yet');
  cut(h, a, 500);
  cut(h, a, 500);
  near(r.skill.spTotal, before + 3, 'one Break');
  cut(h, b, 1000);
  near(r.skill.spTotal, before + 6, 'an aerial enemy counts');
  cut(h, far, 1000);
  near(r.skill.spTotal, before + 6, 'out of range');
  const extra = [];
  for (let i = 0; i < 10; i++) {
    extra.push(h.spawn(WALL, { pos: [11, 3] }));
    cut(h, extra[i], 1000);
  }
  const target = h.spawn(WALL, { pos: [9, 3] });
  const hits = hitsOf(h, r);
  h.runUntil(() => target.findBuff('palsy'), 5);
  near(target.toughness, 1000 - 50 * 2.2, '12 Breaks');
  near(hits.find((x) => x[0] === target)[2], 240 * 2.2, 'damage', 0.01);
  h.runUntil(() => !r.skill.active, 5);
  // The bonus is spent.
  fill(r);
  h.run(9);
  fill(r);
  hits.length = 0;
  h.runUntil(() => hits.some((x) => x[1] === 'skill'), 5);
  near(hits.find((x) => x[1] === 'skill')[2], 240, 'back to normal', 0.01);
  assert.deepEqual(h.b.errors, []);
});

test('Energy from Breaks during the skill is paid when it ends and the bonus goes to the next cast', () => {
  const h = battle([place('r', 4)]);
  const r = h.unit('r');
  const foes = [0, 1].map(() => h.spawn(WALL, { pos: [10, 5] }));
  const tank = h.spawn(WALL, { pos: [10, 3] });
  h.step();
  for (const foe of foes) foe.toughness = 60;
  fill(r);
  const hits = hitsOf(h, r);
  h.runUntil(() => r.skill.active, 3);
  h.runUntil(() => foes[0].toughnessRecovering && foes[1].toughnessRecovering, 3);
  assert.equal(r.skill.active, true);
  assert.equal(r.skill.spTotal, 0);
  h.runUntil(() => !r.skill.active, 5);
  near(r.skill.spTotal, 6, 'two Breaks', 0.05);
  const first = hits.filter((x) => x[0] === tank && x[1] === 'skill');
  assert.equal(first.length, 3);
  for (const x of first) near(x[2], 240, 'this cast is unchanged', 0.01);
  h.run(9);
  fill(r);
  hits.length = 0;
  h.runUntil(() => hits.some((x) => x[1] === 'skill'), 5);
  near(hits.find((x) => x[1] === 'skill')[2], 288, 'the next cast', 0.01);
});

test('retreat and death drop the banked Energy and the bonus', () => {
  for (const leave of ['retreat', 'death']) {
    const h = battle([place('r', 4)]);
    const r = h.unit('r');
    const foe = h.spawn(WALL, { pos: [10, 5] });
    h.step();
    fill(r);
    h.runUntil(() => r.skill.active, 3);
    cut(h, foe, 1000);
    if (leave === 'retreat') h.b.retreat(r);
    else h.b.dealDamage({ source: null, target: r, type: 'true', amount: 1e6 });
    assert.equal(r.skill.active, false);
    cut(h, h.spawn(WALL, { pos: [10, 5] }), 1000);
    if (leave === 'death') {
      assert.equal(r.alive, false);
      assert.deepEqual(h.b.errors, []);
      continue;
    }
    assert.ok(h.b.redeploy(r));
    near(r.skill.spTotal, 10, 'initial SP again', 0.1);
    const hits = hitsOf(h, r);
    h.run(10);
    fill(r);
    h.runUntil(() => hits.some((x) => x[1] === 'skill'), 5);
    near(hits.find((x) => x[1] === 'skill')[2], 240, 'no bonus', 0.01);
    assert.deepEqual(h.b.errors, []);
  }
});

test('two players keep separate bonuses', () => {
  const h = battle([], {
    players: ['p1', 'p2'].map((playerId, seat) => ({
      playerId,
      seat,
      units: [{ ...place(`r${seat}`, seat ? 8 : 3) }],
      bonds: {},
    })),
  });
  const [a, b] = [h.unit('r0'), h.unit('r1')];
  const foes = [h.spawn(WALL, { pos: [10, 4] }), h.spawn(WALL, { pos: [10, 9] })];
  h.step();
  h.b.reduceToughness(b, foes[0], 1000);
  fill(a);
  fill(b);
  const [ha, hb] = [hitsOf(h, a), hitsOf(h, b)];
  const skill = (list) => list.find((x) => x[1] === 'skill');
  h.runUntil(() => skill(ha) && skill(hb), 5);
  near(skill(ha)[2], 264, 'the Break was in her range', 0.01);
  near(skill(hb)[2], 240, 'not in hers', 0.01);
});

function prep(t, seed = 1) {
  const h = makeMatch({
    data: built.data,
    rules: built.rules,
    mode: 'solo',
    modeId: officialModeId(built.data.config, 'solo', 'NORMAL'),
    seed,
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  return h;
}

// Firefly is the only other member of the Break bond in this content.
test('selling her grants one character of the largest bond from the pool, from bench or board', (t) => {
  assert.equal(built.data.garrisons[SOLD].eventType, 'SERVER_CHESS_SOLD');
  for (const chessId of [N, E])
    for (const area of ['hand', 'board'])
      for (const level of [3, 1]) {
        const label = `${chessId} ${area} level ${level}`;
        const h = prep(t);
        const { pool } = h.m;
        const ps = h.ps('p_0');
        ps.shop.level = level;
        const cap = pool.cap(N);
        const deploy = (piece) => {
          for (let row = 9; row <= 12; row++)
            for (let col = 0; col <= 10; col++)
              if (
                !ps.board.has(`${row},${col}`) &&
                h.m.handle('p_0', { t: 'g.move', uid: piece.uid, to: { area: 'board', row, col } }).ok
              )
                return;
          assert.fail('no free tile');
        };
        deploy(ps.acquireChess(FIREFLY, {}));
        const piece = ps.acquireChess(chessId, {});
        assert.equal(pool.left(N), cap - (chessId === E ? 3 : 1), label);
        if (area === 'board') deploy(piece);
        assert.equal(ps.find(piece.uid).area, area);
        assert.equal(ps.bonds[B('break')].count, area === 'board' ? 2 : 1, label);
        const left = pool.left(FIREFLY);
        const seen = new Set(ps.allChess().map((p) => p.uid));
        assert.deepEqual(ps.sell(piece.uid), { ok: true });
        const got = ps.allChess().filter((p) => !seen.has(p.uid));
        // Firefly is tier 2, above a level 1 shop.
        assert.deepEqual(
          got.map((p) => p.id),
          level === 3 ? [FIREFLY] : [],
          label,
        );
        assert.equal(pool.left(N), cap, 'her copies are back');
        assert.equal(pool.left(FIREFLY), left - got.length, 'one copy is taken');
        assert.deepEqual(h.logs.error, []);
      }
});

test('selling another character triggers nothing, and she never grants herself', (t) => {
  const h = prep(t);
  const ps = h.ps('p_0');
  ps.shop.level = 6;
  const kept = ps.acquireChess(N, {});
  const other = ps.acquireChess(FIREFLY, {});
  assert.deepEqual(ps.sell(other.uid), { ok: true });
  assert.deepEqual(
    ps.allChess().map((p) => p.uid),
    [kept.uid],
  );
  // Her own bond is the largest, and no other member has a copy left.
  h.m.pool.take(FIREFLY, 999);
  ps.bonds[B('break')].count = 9;
  assert.deepEqual(ps.sell(kept.uid), { ok: true });
  assert.deepEqual(ps.allChess(), []);
  assert.deepEqual(h.logs.error, []);
});

test('the kit fights in the SES sandbox', async (t) => {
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
    battleId: 'rappa-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [{ playerId: 'p1', seat: 0, units: [{ ...place(1, 8), row: 9 }], bonds: {} }],
    routes: [{ start: [9, 10], end: [9, 2], motion: 'WALK' }],
    spawns: [{ time: 21, enemyKey: 'enemy_1234_dsubrl_2', count: 12, interval: 0.5, routeIndex: 0 }],
  });
  let casts = 0;
  let on = false;
  for (let i = 0; i < 60; i++) {
    const { snap } = await host.step(30);
    const now = snap.units.some((row) => row[7] & UF.SKILL);
    if (now && !on) casts++;
    on = now;
  }
  assert.ok(casts >= 1, 'she casts in the sandbox');
});
