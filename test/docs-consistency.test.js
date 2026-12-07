// Implemented behavior and its retained engineering references.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameData } from '../server/match/gamedata.js';
import { helperOrder } from '../server/match/unite.js';
import { NET_DEFAULTS } from '../server/net.js';
import { SOLO_RECONNECT_FALLBACK_SEC } from '../server/lobby.js';
import { moduleTypeIconUrl } from '../public/js/ui/assetUrls.js';
import { validateC2S } from '../shared/protocol.js';
import { ERR, PHASE } from '../shared/constants.js';
import {
  PROJECTILE_SPEEDS,
  BOOMERANG_RETURN_SPEED,
  ELEMENT,
  ELEMENT_ORDER,
  DOWN_STATE,
  BLOCK_RADIUS,
  FORCED_EXIT,
  ASPD_MIN,
  BOSS_POOL_MIN_HP,
  AUTO_OP_COOLDOWN,
  ALLY_COLLIDER_RADIUS,
} from '../server/sim/constants.js';
import { SKILL_SUMMON_START_DEPLOY, BOND_LAYER_CAP, BOSS_HIT_LIMIT, layerGainRoom } from '../shared/constants.js';
import * as SIM_CONST from '../server/sim/constants.js';
import { MULTI_ROUND_BOUNTY_BATTLES } from '../server/match/choices.js';
import { SELF_BOUND, PART_TRANSFER, BLADE_TRANSFER, DRONE_LINK_BASE } from '../server/sim/content/bosses.js';
import * as BOARD from '../server/match/board.js';
import * as DAMAGE from '../server/sim/attack.js';
import { SUB } from '../server/sim/professions.js';
import { ENEMY_REACH } from '../public/js/render/pick.js';
import { BAND_TURN_SECONDS } from '../server/match/Match.js';
import { SPINE_EVICT_DELAY_MS, SPINE_QUIET_DELAY_MS } from '../public/js/assets.js';
import { RETRY_DELAYS_MS } from '../public/js/data.js';
import { DATA, makeMatch } from './match/harness.js';
import { KIT_FILES } from '../server/sim/content/kits/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const doc = (p) => readFileSync(join(ROOT, p), 'utf8');
/** server/sim/Battle.js with its method modules (server/sim/battle/*.js) as one text. */
const battleText = () =>
  [
    doc('server/sim/Battle.js'),
    ...readdirSync(join(ROOT, 'server/sim/battle'))
      .sort()
      .map((f) => doc(`server/sim/battle/${f}`)),
  ].join('\n');
// the Match class: the façade (constructor) and its method modules (server/match/match/)
const matchText = () =>
  [
    doc('server/match/Match.js'),
    ...readdirSync(join(ROOT, 'server/match/match'))
      .sort()
      .map((f) => doc(`server/match/match/${f}`)),
  ].join('\n');
// the PlayerState class: the façade (header, constructor) and its method modules (server/match/player/)
const playerText = () =>
  [
    doc('server/match/PlayerState.js'),
    ...readdirSync(join(ROOT, 'server/match/player'))
      .sort()
      .map((f) => doc(`server/match/player/${f}`)),
  ].join('\n');
// the sources of a former kits/tierN.js: its helpers (kits/shared/tierN.js) and its kit files (kits/ops/, kits/index.js)
const tierSources = (t) => [
  `server/sim/content/kits/shared/tier${t}.js`,
  ...KIT_FILES[t - 1].map((f) => `server/sim/content/kits/ops/${f}`),
];
const META = doc('docs/META.md');
const PROTOCOL = doc('docs/PROTOCOL.md');
const DATA_MD = doc('docs/DATA.md');
const SIM = doc('docs/SIM.md');
const PLAYING = doc('docs/PLAYING.md');
const DEPLOY = doc('docs/DEPLOY.md');
/** The table row of DATA.md whose first cell is `key` (backticked), or ''. */
const dataRow = (key, from = 0) => {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`^\\|\\s*\`${esc}\`\\s*\\|[^\\n]*`, 'm').exec(DATA_MD.slice(from));
  return m ? m[0] : '';
};

test('combat limits and the boss overtime are REAL seconds (code) and the docs say so', () => {
  const gd = new GameData(DATA, 'mode_multi_hard');
  assert.equal(gd.combatTimeScale, 2);
  assert.equal(gd.combatTimeLimit(1), 2 * gd.combatTimeLimitReal(1), 'Battle limit = 2 × data (game s)');
  assert.equal(gd.bossOvertimeAfterReal, 150);
  assert.equal(gd.bossOvertimeDue(300), 0, 'nothing at 150 real s = 300 game s');
  assert.equal(gd.bossOvertimeDue(302), 1, 'the first point at 151 real s');
  assert.equal(gd.bossOvertimeDue(320), 10, '1 LP per real second');
  assert.equal(gd.bossLevelTime(14), 120, 'the Final Assault countdown (not a hard stop)');
  // DATA
  assert.match(
    dataRow('combatTimeLimit', DATA_MD.indexOf('`rounds[r]`:')),
    /\*\*real\*\* seconds/,
    'rounds[r].combatTimeLimit row',
  );
  assert.match(dataRow('maxPlayTime'), /\*\*real\*\* seconds/, 'waves.json maxPlayTime row');
  assert.match(dataRow('bossOvertimeAfter'), /\*\*real\*\* second/, 'rounds[r].bossOvertimeAfter row');
  assert.match(dataRow('levelMaxPlayTime'), /countdown/);
  assert.match(META, /150 real s/);
  assert.match(META, /`m\.public\.overtimeAt`/);
  assert.match(SIM, /2 × the round's combatTimeLimit/);
});

test('联防 helpers follow unite.helperOrder (units > active bond > standing > seat; LP plays no part) and the docs name it', () => {
  const player = (playerId, seat, lp, units, bond = false) => ({
    playerId,
    seat,
    lp,
    deployCount: units,
    board: new Map(),
    layers: {},
    bonds: bond ? { bond_x: { active: true, layers: 5 } } : {},
  });
  const m = { gd: { unite: { maxHelpers: 2 } } };
  const a = player('a', 0, 40, 3); // most LP, fewest units
  const b = player('b', 1, 1, 5); // most units
  const c = player('c', 2, 2, 5, true); // most units + an active bond
  const order = helperOrder(m, [a, b, c], new Map()).map((p) => p.playerId);
  assert.deepEqual(order, ['c', 'b'], 'LP never decides; the first helper (right-hand field) is c');
  // the tie-break is the layers the 联防 will fight with: stored plus this round's pending gains, capped at 999
  const reached = (playerId, seat, stored, pending) => ({
    playerId,
    seat,
    lp: 10,
    deployCount: 4,
    board: new Map(),
    layers: { bond_x: stored },
    pendingLayerGains: pending,
    bonds: { bond_x: { active: true, layers: stored } },
  });
  const hi = reached('A', 0, 200, { bond_x: 50 }); // fights at 250
  const lo = reached('B', 1, 230, null); // fights at 230
  assert.deepEqual(
    helperOrder(m, [lo, hi], new Map()).map((p) => p.playerId),
    ['A', 'B'],
  );
  const capped = reached('C', 2, 990, { bond_x: 50 }); // 999, not 1040
  const under = reached('D', 3, 995, null);
  assert.deepEqual(
    helperOrder(m, [under, capped], new Map()).map((p) => p.playerId),
    ['C', 'D'],
  );
  assert.match(META, /unite\.js helperOrder/);
  assert.match(DATA_MD, /server\/match\/unite\.js helperOrder/);
  assert.ok(!/spawn window ≤ 40 % of the limit/.test(META), 'META §7: the 联防 timing is the official one');
});

test('boss results: no synthetic zero for a running boss field (docs), handover documented', () => {
  assert.match(META, /hands the field to the partner's replica or the server/);
});

test('reconnect windows: co-op 10 min, solo singleReconnectTime 24 h (code, data, every doc)', () => {
  assert.equal(NET_DEFAULTS.reconnectWindowMs, 10 * 60_000);
  assert.equal(SOLO_RECONNECT_FALLBACK_SEC, 86_400);
  assert.equal(DATA.config.constants.singleReconnectTime, 86_400);
  assert.match(META, /singleReconnectTime/);
  assert.match(dataRow('constants'), /singleReconnectTime/);
  for (const [name, text] of [
    ['PLAYING', PLAYING],
    ['DEPLOY', DEPLOY],
  ]) {
    assert.match(text, /24\s*(?:hours?|h)\b/i, `${name}: solo resume window`);
    assert.match(text, /10\s*(?:minutes?|min)\b/i, `${name}: co-op window`);
  }
  assert.ok(
    !/auto-played by AI while offline without choosing AFK AI/.test(PLAYING),
    'PLAYING: a dropped seat is not AI-played unless AFK AI',
  );
});

test('equipment: g.equip replaceUid and locked equipped items are in the contract docs', () => {
  assert.match(META, /g\.equip\s*\n?\s*\{ itemUid, targetUid, replaceUid \}/);
  assert.match(PLAYING, /equipped items are locked onto the operator/i);
});

test('battleId is unique per match although field ids repeat (code)', () => {
  const h = makeMatch({
    mode: 'coop',
    difficulty: 'FUNNY',
    humans: 2,
    bots: 1,
    seed: 4242,
    fake: true,
    clientCombat: true,
    captureFrames: false,
  });
  h.autoHumans();
  const byId = new Map(); // battleId → 'round|fieldId'
  h.onSend.push((pid, msg) => {
    if (msg.t !== 'b.start') return;
    const key = `${msg.spec && msg.spec.round}|${msg.fieldId}`;
    if (!byId.has(msg.battleId)) byId.set(msg.battleId, key);
    else assert.equal(byId.get(msg.battleId), key, 'one battleId never names two battles');
  });
  h.start();
  h.run(() => h.ended != null || h.m.round >= 4, { maxSteps: 2e6 });
  h.m.dispose();
  const keys = [...byId.values()];
  assert.ok(keys.length >= 4, `battles seen (${keys.length})`);
  assert.equal(new Set(keys).size, keys.length, 'every battle has its own id');
  const own = [...byId].filter(([, k]) => k.endsWith('|n:p_0')).map(([id]) => id);
  assert.ok(own.length >= 2 && new Set(own).size === own.length, 'the same fieldId gets a new battleId every round');
  for (const [id, key] of byId) {
    const round = key.split('|')[0];
    assert.ok(id.split('.')[1] === round, `${id}: <prefix>.<round>.<seq>[.<fieldId>]`);
    assert.ok(id.length <= 64, 'protocol ids are ≤ 64 chars');
  }
});

test('stages: 标准 = 战场#01 only (data) and the docs say so; road-over-floor lanes documented', () => {
  for (const id of ['mode_multi_funny', 'mode_single_funny'])
    assert.deepEqual(DATA.config.modes[id].stages, ['act1autochess_m01'], id);
  assert.ok(!DATA.config.modes.mode_multi_hard.stages.includes('act1autochess_m01'), '绝境 has no 战场#01');
  assert.match(dataRow('stages'), /战场#01 only/);
  // 战场#01 lower gate: the col-8 road, not the col-9 floor lane (grid.js blockable-ground preference)
  const path = DATA.stages.act1autochess_m01.groundPaths['9,10->9,2'];
  assert.ok(path.some(([r, c]) => r === 10 && c === 8) && !path.some(([r, c]) => r === 10 && c === 9), 'col-8 road');
  assert.match(dataRow('groundPaths` / `groundPathsWithDevices'), /road-over-floor/);
  assert.match(SIM, /fewest non-blockable tiles/);
});

test('module type icons come from the local-client art, case-insensitively (code + DESIGN §13)', () => {
  const local = { groups: { module: { 'PRI-X': { path: 'a.png' }, 'isw-a': { path: 'b.png' } } } };
  assert.equal(moduleTypeIconUrl(local, 'PRI-X'), 'a.png');
  assert.equal(moduleTypeIconUrl(local, 'ISW-α'), 'b.png', 'Greek letter → Latin file name');
  assert.equal(moduleTypeIconUrl(null, 'PRI-X'), null, 'no local art ⇒ lettered fallback');
});

test('solo pause: g.pause {on} is solo-only and m.public.paused follows (code) — documented everywhere', () => {
  assert.equal(validateC2S({ t: 'g.pause', on: true }), null, 'protocol knows g.pause {on}');
  const co = makeMatch({ mode: 'coop', difficulty: 'FUNNY', humans: 1, bots: 1, seed: 7, fake: true });
  co.start();
  assert.equal(co.m.handle('p_0', { t: 'g.pause', on: true }).error, ERR.WRONG_PHASE, 'co-op battles never pause');
  assert.equal(co.m.publicView().paused, false);
  co.m.dispose();
  const solo = makeMatch({ mode: 'solo', difficulty: 'FUNNY', humans: 1, seed: 7, fake: true });
  solo.start();
  assert.equal(solo.m.handle('p_0', { t: 'g.pause', on: true }).error, ERR.WRONG_PHASE, 'no battle running yet');
  assert.deepEqual(solo.m.handle('p_0', { t: 'g.pause', on: false }), { ok: true }, 'on: false is always accepted');
  solo.m.dispose();
  assert.match(META, /`m\.public\.paused`|`paused`\n?\(solo pause/);
  assert.match(PLAYING, /During Solo Simulation combat, use \*\*Pause\*\*/);
});

test('temp overflow (user playtest #3 item 3): kept through the round start, resolved at the deadline of the first prep its player can act in (code) — every doc says so', () => {
  const h = makeMatch({ mode: 'coop', difficulty: 'NORMAL', humans: 2, seed: 4343, fake: true }).start();
  const m = h.m;
  const ps = h.ps('p_0');
  // distinct plain equipment (two identical ones would merge)
  const plain = Object.values(DATA.items)
    .filter((i) => i.itemType === 'EQUIP' && !i.isGolden && i.kind === 'passive')
    .map((i) => i.itemId ?? i.id);
  assert.ok(plain.length > ps.hand.length);
  h.toPrep(1);
  assert.ok(
    h.drive(() => m.phase === PHASE.SETTLE && m.round === 1),
    'SETTLE of R1',
  );
  ps.hand.fill(null);
  plain.slice(0, ps.hand.length).forEach((id, i) => {
    ps.hand[i] = ps.newPiece('item', id);
  });
  const late = ps.newPiece('item', plain[ps.hand.length]);
  assert.equal(ps.stow(late), 'temp', 'a gain after the battle with a full hand overflows into temp');
  h.toPrep(2);
  assert.ok(ps.temp.includes(late), 'not wiped at the round start');
  assert.equal(ps.tempDue(late), ps.prepsEnded, 'due at the end of this prep — the first one its player can act in');
  assert.equal(ps.privateView().canReady, false, 'it blocks Ready');
  assert.ok(
    h.drive(() => m.phase === PHASE.COMBAT && m.round === 2, { ready: false }),
    'the prep deadline passes',
  );
  assert.ok(!ps.temp.includes(late), 'resolved at that deadline');
  m.dispose();
  assert.ok(!/temp wiped \(reward offers/.test(META) && !/wiped at the round start/.test(META), 'META §1 / rules');
  assert.match(META, /PlayerState\.tempDue/);
});

test('回环射手 boomerang and 蕾缪安 S3 shells (user playtest #3 items 4–5): code', () => {
  assert.equal(PROJECTILE_SPEEDS.boomerang, 15, 'PRTS 跃跃: out 15');
  assert.equal(BOOMERANG_RETURN_SPEED, 3.75, 'PRTS 跃跃: back 3.75');
  assert.equal(SUB.loopshooter.projectile, 'boomerang');
  assert.equal(typeof SUB.loopshooter.canAttack, 'function', 'attacks only while holding the boomerang');
  assert.match(SIM, /boomerang 15 out,\s*3\.75 back/);
  assert.ok(
    !/next attack waits for the boomerang \(2 × distance \/ 10 s\)/.test(SIM),
    'SIM §8: the old lob rule is gone',
  );
  assert.match(SIM, /`none\|arrow\|bolt\|bomb\|lob\|orb\|drone\|enemy\|boomerang\|droneBomb\|chain\|chainHeal`/);
  // 蕾缪安: one shell every 0.3 s after the skill (PRTS), fx 'bombardShell' then 'bombard' — the kit's constants
  const kit = readFileSync(join(ROOT, 'server/sim/content/kits/ops/chess_char_6_01-lemuen.js'), 'utf8');
  assert.match(kit, /const LEMUEN_SHELL_INTERVAL = 0\.3;/);
  assert.match(kit, /battle\.fx\('bombardShell'/);
  assert.match(SIM, /S3 礼炮·强制追思/);
});

test('lost models, live LP, detail card order, static game data (user playtest #3): code', () => {
  assert.equal(SPINE_EVICT_DELAY_MS, 1000);
  assert.equal(SPINE_QUIET_DELAY_MS, 3000);
  assert.deepEqual([...RETRY_DELAYS_MS], [600, 2000]);
  const panel = readFileSync(join(ROOT, 'public/js/ui/detailPanel.js'), 'utf8');
  assert.match(
    panel,
    /CHESS_SECTIONS = Object\.freeze\(\[\s*'head',\s*'garrison',\s*'trait',\s*'stats',\s*'skill',\s*'module',\s*'equip',\s*'talents'/,
  );
  assert.match(panel, /export function garrisonTypeIconKey\(garrison\)/);
  assert.match(PLAYING, /marks pending LP loss in red with `−N`/);
});

test('user playtest #4: picking by tile, timers, 机变 two taps, down / element state, content — code and every doc agree', () => {
  // #1 the tile under the pointer; the dragged model held under the pointer (no touch lift, probe or body shapes) —
  // standing on the pointer's tile while that is a legal target (§27.62, the official deploy drag)
  assert.equal(ENEMY_REACH, 0.6);
  const app = readFileSync(join(ROOT, 'public/js/render/app.js'), 'utf8');
  const tune = readFileSync(join(ROOT, 'public/js/render/app/tune.js'), 'utf8');
  assert.match(tune, /export const DRAG_HOLD_TILES = 0\.45;/);
  assert.match(app, /dragStandTile\(p\)/);
  assert.ok(
    !/TOUCH_LIFT_TILES|drawnAt|pickShape|pieceDragOver/.test(app),
    'no touch lift, pixel probe or body shapes (user playtest #4 item 1)',
  );
  assert.match(PLAYING, /ground-tile snapping/);
  for (const [name, text] of [['PLAYING', PLAYING]]) {
    assert.ok(!/rendered operator body silhouette/.test(text), `${name}: no body picking`);
    assert.ok(!/lifted above your finger/.test(text), `${name}: no touch lift`);
  }
  // #3 a single human is untimed outside battles (code + docs)
  const lone = makeMatch({ mode: 'coop', difficulty: 'FUNNY', humans: 1, bots: 1, seed: 8, fake: true }).start();
  assert.equal(lone.m.soloUntimed, true);
  assert.equal(lone.m.publicView().deadline, 0, 'no briefing countdown');
  lone.m.dispose();
  assert.match(META, /solo \/ single human untimed/);
  // #4 one countdown: BAND_TURN_SECONDS per turn (code = data = docs)
  assert.equal(BAND_TURN_SECONDS, 50);
  assert.equal(DATA.config.timers.bandTurn, BAND_TURN_SECONDS);
  assert.match(META, /`Match\.BAND_TURN_SECONDS` 50/);
  assert.match(
    META,
    /`ev\.preview` true/,
    'META: onBattleStart handlers must not change the match for the stats preview',
  );
  // #2 机变 two taps
  assert.match(PLAYING, /Picking any Improv card requires \*\*clicking twice\*\*/);
  // #8 / #9 element gauges (爆发冷却) and knocked-out operators
  assert.equal(ELEMENT.erosion.ally.duration, 10, "operators' 侵蚀 burst has its 10 s cooldown");
  assert.deepEqual(ELEMENT_ORDER.slice(0, 4), ['neural', 'erosion', 'burn', 'apoptosis']);
  assert.deepEqual({ ...DOWN_STATE }, { COUNTING: 0, WAIT_DP: 1, WAIT_TILE: 2 });
  assert.match(SIM, /`burstLocked\(unit\)` in attack\.js/);
  assert.match(SIM, /损伤抵抗 = the target's data `epResistance`/);
  assert.ok(!/800 phys; no lock/.test(SIM), "SIM §3: operators' 侵蚀 locks too");
  assert.match(SIM, /`down: \[\[id, respawnAt, respawnTime, state, row, col\]\]`/);
  // #5 / #11 / #12 data rules
  const special = DATA.items.chess_item_4_09_e_a;
  assert.ok(special.shopExcluded && special.shopExcludedBy, '灼燃维式重锤 is never sold');
  assert.match(dataRow('shopExcluded`, `shopExcludedBy'), /isShopItem/);
  // (#11 revisited by user playtest #6: the drone is a hand piece again, still only on the field when her skill fires)
  assert.equal(
    DATA.tokens.token_10000_silent_healrb.placeable,
    true,
    "赫默's drone is a hand piece (user playtest #6)",
  );
  assert.match(dataRow('displayType`, `placeable'), /manually deployable summon/);
  assert.ok(!/ATK\/HP are \*\*replaced\*\*/.test(DATA_MD), 'DATA: 炎佑 stats are added (最终加算)');
});

test('user playtest #5: blocking, 联防 forced exit, huge bosses, element pipeline, maps, phone camera — code and every doc agree', () => {
  // #4 blocking: the contact radius (code = §5.5 = SIM)
  assert.deepEqual({ ...BLOCK_RADIUS }, { ground: 0.70709997, fly: 0.8944, device: 0.4472 });
  assert.match(SIM, /taken over by another operator in contact with room, else they walk on/);
  // #2 联防: carryState { down: true } → FORCED_EXIT (code = §5.1 / §5.5 / §6.1 / §18.3)
  assert.equal(FORCED_EXIT, 'forcedExit');
  // #10 huge bosses: hit areas (§3), 自缚 (§7)
  assert.equal(SELF_BOUND.length, 7);
  // #3 elements: one hasHp, the pipeline guard, 脆弱 vs 元素伤害, element healing per type
  assert.equal(typeof DAMAGE.hasHp, 'function');
  for (const f of [...tierSources(5), ...tierSources(6), 'server/sim/content/items/battle.js']) {
    assert.ok(!/const hasHp = /.test(readFileSync(join(ROOT, f), 'utf8')), `${f}: no local hasHp copy`);
  }
  assert.match(SIM, /lowers element\s+`el`, or every element type, each by `amount` on its own/);
  // audit rows as corrected by the reviews
  // #7 boss-field deploy: the board row shift has one name, the opposite of prepfield's
  assert.equal(BOARD.BOARD_ROWS_ABOVE_BOSS, 7);
  assert.equal(
    BOARD.BOSS_ROW_SHIFT,
    undefined,
    'board.js: no BOSS_ROW_SHIFT (render/prepfield.js has the opposite sign)',
  );
  // #9 phone prep camera: §18.1's v2.3 figures superseded
  assert.ok(
    !/71 % now/.test(readFileSync(join(ROOT, 'public/css/devices.css'), 'utf8')),
    'devices.css: no stale figure',
  );
  // #1 / #5 / #4 player guide
  // integration QA residuals (the melee-only blocked-first rule is superseded by §20.3 — the user's "阻挡了就一定要能打到",
  // checked in the §20 test); the forced-out timer is re-read after battleStart; the gauge intake's 5 % floor; the boss
  // field's devices
  assert.match(SIM, /Right after `battleStart`\s+its timer is re-read/);
  assert.match(SIM, /max\(5 %, 1 − 损伤抵抗 \/ 100\)/);
  // the user's follow-up: the boss field's row-6 blowers show in the normal views (code = §19.7); the 联防 timer restart
  // is confirmed (§19.3)
  const layout = readFileSync(new URL('../public/js/render/board3d/layout.js', import.meta.url), 'utf8');
  assert.ok(!/BOSS_WALL_ROW/.test(layout), 'no boss-field device filter in the 3D board');
});

test('user playtest #6: summons, skill triggers, blocking, push force, enemies, boss pool, bounties, element gauge — code and every doc agree', () => {
  assert.equal(SKILL_SUMMON_START_DEPLOY, true, '#1/#2: a placed skill summon deploys once at the battle start (PRTS)');
  assert.match(SIM, /deploys once at the battle start/);
  for (const [name, text] of [
    ['build-data', readFileSync(join(ROOT, 'tools/build-data.mjs'), 'utf8')],
    ['DATA.md', DATA_MD],
  ]) {
    assert.ok(
      !/question to the user|awaits the user's confirmation/.test(text),
      `${name}: the 凯瑟琳 question is settled`,
    );
  }
  assert.equal(MULTI_ROUND_BOUNTY_BATTLES, 2, "#4: multi-round bounties last two battles (the user's call)");
  assert.match(META, /MULTI_ROUND_BOUNTY_BATTLES = null` restores the official red "每场"/);
  assert.equal(ALLY_COLLIDER_RADIUS, 0.25, '#12: ranged enemies reach an operator by its 0.25 collider');
  assert.match(SIM, /centre distance ≤ `rangeRadius` \+ `ALLY_COLLIDER_RADIUS` 0\.25/);
  assert.match(SIM, /\*\*every blocker\*\* — melee units/);
  assert.ok(!/targets by its range alone: no/.test(SIM), 'SIM: the melee-only rule is gone');
  const battleSrc = battleText();
  assert.ok(
    !/meleeUnit/.test(battleSrc) &&
      !/export function meleeUnit/.test(readFileSync(join(ROOT, 'server/sim/targeting.js'), 'utf8')),
    'no melee gate in the engine',
  );
  // #15 / #16: skill triggers and the 3 s operation cooldown (code = §5.6 = §19.2 superseded)
  assert.equal(AUTO_OP_COOLDOWN, 3);
  assert.ok(
    !/the battle-start part is left out/.test(readFileSync(join(ROOT, 'server/sim/constants.js'), 'utf8')),
    'AUTO_OP_COOLDOWN comment',
  );
  assert.match(DATA_MD, /13 MANUAL skills \(26 normal \+ elite records\)/);
  // #14 / #17: push force vs weight, ASPD floor, 孤立 (code = §5.2 / §5.3 / §5.4 = §20.3)
  assert.equal(ASPD_MIN, 20);
  // #5: the boss pool floor and the verdict (code = §5.5 = §14 = §6.1)
  assert.equal(BOSS_POOL_MIN_HP, 1);
  // #7 / #19: the 联防 counter (§17.5 revised, §8.2, §14) and the promotion reward (§6.2)
  assert.match(
    doc('shared/protocol.js'),
    /leaksBy: \(v\) => isMap\(v, RESULT_LIMITS\.players, isId, \(x\) => isNum\(x, 0, 1e6\)\)/,
  );
  // #11 / #9 / #13: the gauge look (§18.3 / §19.5 superseded, §8.2 fill), model scale and fear (§9, §5.3, §2)
  // the 机变 card and the card tap (§10 = §18.2 = §20.7)
});

test('user playtest #6 follow-up: a merge consuming a deployed copy puts the elite on that tile', () => {
  const PS = doc('server/match/PlayerState.js');
  // code: one deployed copy + one hand copy + the acquired one → the elite on the deployed copy's tile
  const h = makeMatch({ mode: 'solo', difficulty: 'NORMAL', seed: 71 }).start();
  h.toPrep(1);
  h.setStage('act2autochess_m04');
  const m = h.m;
  const ps = h.ps('p_0');
  for (const p of [...ps.board.values(), ...ps.hand.filter(Boolean)]) if (p.kind === 'chess') ps.returnCopies(p);
  ps.board.clear();
  ps.hand.fill(null);
  ps.recompute();
  const id = Object.values(DATA.chess).find(
    (c) =>
      !c.isGolden &&
      c.tier === 1 &&
      c.position === 'MELEE' &&
      m.pool.has(c.chessId) &&
      m.gd.mergeCount(c.chessId) === 3 &&
      !m.gd.placeableTokens(c.chessId).length,
  ).chessId;
  const [r, c] = BOARD.legalTiles(ps.deployMap(), 'melee')[0];
  const a = ps.newPiece('chess', id, { poolCopies: m.pool.take(id, 1) });
  a.dir = 'UP';
  ps.board.set(BOARD.tileKey(r, c), a);
  ps.hand[0] = ps.newPiece('chess', id, { poolCopies: m.pool.take(id, 1) });
  ps.recompute();
  const elite = ps.acquireChess(id, { source: 'test' });
  assert.equal(ps.find(elite.uid).key, BOARD.tileKey(r, c), "the elite on the deployed copy's tile");
  assert.equal(elite.dir, 'UP');
  m.dispose();
  const official = /若消耗已部署至作战区的干员，则发送至作战区对应位置/;
  // its machine-readable companion too (not read by build-data; the tile among several deployed copies is assumed)
  const promo = JSON.parse(doc('sources/arknights/01-core-data.json'))._criticAddendum.promotion;
  assert.match(promo.eliteGoesTo, official, '01-core-data.json promotion.eliteGoesTo quotes PRTS');
  assert.notEqual(promo.eliteGoesTo, 'hand');
  assert.equal(promo.eliteTileAmongSeveralDeployed?.assumed, true);
  for (const [name, text] of [
    ['META', META],
    ['SIM', SIM],
    ['PlayerState', PS],
  ])
    assert.match(text.replace(/\s+|\/\/\s/g, ''), official, `${name} quotes PRTS`);
  assert.match(META, /of several, the one that deploys first \(col asc, then row desc; `board\.js mergeTile`/);
  assert.ok(
    !/it takes a freed\s+board tile of a consumed copy only when the hand and temp are both full/.test(META),
    'META: the old fallback-only wording is gone',
  );
  assert.ok(
    !/only with the hand and temp both full does it take a/.test(PS),
    'PlayerState header: the old fallback-only wording is gone',
  );
});

test('playtest6b follow-up: leader HP, 直接乘算, elite to the board, one official 999 cap, 限伤 300000, the 胄 kit — code and every doc agree', () => {
  // the intro names the follow-up and the four sections, in merge order
  // one layer cap: shared/constants.js only — the boss-HP branch's sim/constants.js copy is gone
  assert.equal(BOND_LAYER_CAP, 999);
  assert.equal(layerGainRoom(995, 10), 4);
  assert.ok(
    !('BOND_LAYER_CAP' in SIM_CONST) && !('layerRoom' in SIM_CONST),
    'no second cap in server/sim/constants.js',
  );
  for (const f of ['server/match/player/economy.js', 'server/match/match/settle.js', 'server/sim/battle/economy.js']) {
    const src = doc(f);
    assert.match(src, /layerGainRoom/, `${f} clamps with layerGainRoom`);
    assert.ok(!/layerRoom\b/.test(src), `${f}: no layerRoom`);
  }
  for (const [name, src] of [
    ['Match', matchText()],
    ['PlayerState', playerText()],
  ])
    assert.ok(!/layerRoom\b/.test(src), `${name}: no layerRoom`);
  // 限伤: official constant, not an overflow — no doc keeps the boss-HP branch's "fixed-point overflow, not modelled"
  assert.equal(BOSS_HIT_LIMIT, 300000);
  for (const [name, text] of [
    ['DATA', DATA_MD],
    ['SIM', SIM],
    ['META', META],
  ]) {
    assert.ok(
      !/reads as the engine's fixed-point overflow|is \[inference\] and is not modelled|Not modelled: the largest damage/.test(
        text,
      ),
      `${name}: 限伤 is not called an unmodelled overflow`,
    );
    assert.ok(
      !/BOND_LAYER_CAP`?\)? ?\[ASSUMED\]|999 \[ASSUMED\]|awaiting the user's confirmation/.test(text),
      `${name}: the 999 cap is official, not [ASSUMED]`,
    );
  }
  // §20.9: elite settled, 999 / 限伤 official with their flips, the fixed leader pool settled then — replaced on 2026-10-06
  // by the owner's decision adopting PR #209 (a pool per player alive at the fight's start, §25.13.4), which the
  // record points to; the data carries the new rule
  assert.equal(DATA.config.bossHpScale.perPlayer, true, 'the owner adopted the per-player pool (2026-10-06)');
  assert.equal(DATA.config.bossHpScale.aliveScaling, false, "the fixed pool's optional × alive / 4 stays off");
  assert.equal(SIM_CONST.DIRECT_BONUS_STACKING, 'add');
  // leader parts and drones: one share, 1:1 (PRTS 等量); drones read the pool
  assert.equal(PART_TRANSFER, 1);
  assert.equal(BLADE_TRANSFER, PART_TRANSFER);
  assert.equal(DRONE_LINK_BASE, 'pool');
  assert.match(
    SIM,
    /`PART_TRANSFER` 1 for 斩胄之剑 \/ 破胄之锤 \(`BLADE_TRANSFER`, the same\s+constant\) and 碎铳之簧/,
  );
  assert.ok(!/`PART_TRANSFER` 0\.5 \[ASSUMED\]/.test(SIM), 'SIM: no ½ spring transfer');
  // §20.13: the 胄 audit, short
});

test('playtest6b QA residuals: the held boss result, the cue between two preps, the 可晋升 line — code and every doc agree', () => {
  // the held 'cleared' result: Match (match/reports.js, match/bossRounds.js) = §14 = §20.14 = META
  const match = matchText();
  assert.match(
    match,
    /if \(result\.reason === 'cleared' && pool && reported - f\.bossAcked >= pool\.hp - 1\) \{\s*f\.heldResult = result;/,
  );
  assert.match(
    match,
    /_bossHandover\(f, why, \{ demote = false \} = \{\}\) \{\s*if \(f\.done \|\| f\.mode !== 'client' \|\| f\.heldResult\) return;/,
  );
  assert.match(match, /const BOSS_MIN_CLEAR_GS = 5;/, 'the budget itself is unchanged');
  assert.match(META, /waits for the budget instead \(`f\.heldResult`/);
  // the promotion cue between two preps (render/app.js promoBase) and the touch line (shopBar mergeHint)
  assert.match(doc('public/js/render/app.js'), /if \(prepPieces\.length\) promoBase = prepPieces;/);
  assert.match(doc('public/js/ui/shopBar.js'), /export function mergeHint\(priv, chessId\)/);
});

test('Bounty pools, combat events, splash radii and ticker priority agree with the reference', async () => {
  // §21.2 = §7 = §20.6 superseded = the data
  const pools = {};
  for (const c of Object.values(DATA.choices.cards.bounty))
    if (c && c.draftPool) pools[c.draftPool] = (pools[c.draftPool] || 0) + 1;
  assert.deepEqual(pools, { initial: 42, boss: 20, hunter: 24 }, 'choices.json draftPool counts');
  // §5.4 foesInRadius / §5.3 stealth vs area damage = the engine; splash radii = §5.6 = SIM
  const { Battle } = await import('../server/sim/Battle.js');
  assert.equal(typeof Battle.prototype.foesInRadius, 'function');
  assert.equal(SIM_CONST.CHAIN_RADIUS, 1.7);
  assert.equal(SUB.bombarder.splashRadius, 0.9);
  assert.match(SIM, /1\.7-tile jumps \(constants\.js CHAIN_RADIUS/);
  assert.ok(!/\[OPEN\] PRTS 溅射半径一览/.test(SIM), 'SIM: the splash radii are no longer open');
  // the form fx are state in every client stage (§14 = §21.4 = SIM)
  const { isCosmeticEvent } = await import('../public/js/render/interp.js');
  assert.equal(isCosmeticEvent(['fx', 'phase', 0, 0, { id: 1, form: 'husk' }]), false);
  assert.equal(isCosmeticEvent(['fx', 'burst', 0, 0, {}]), true);
  assert.match(SIM, /render engine's event queue \(`render\/interp\.js isCosmeticEvent`/);
  // the ticker priority (§8.2 = §10 = §21.10 = META = the server constant)
  const { FLOW_TICKER_PRIORITY } = await import('../server/match/Match.js');
  assert.equal(FLOW_TICKER_PRIORITY, 25);
  assert.match(PROTOCOL, /`m\.ticker \{text, id, type, priority, playerId\}`/);
  assert.match(META, /The strip queues by `priority`, highest first/);
  assert.match(PROTOCOL, /skillIndex\?, moduleId\?, items\?, form\?, skin\? \}/);
  assert.match(PROTOCOL, /moveSpeed, range\?, base: \{…same\}\}/);
  assert.match(PROTOCOL, /rewardOffer: null \| \{ tier, source: 'merge'\|'special', label, queued, slots/);
  // §6.6 describes the new bot; the old one-liner is gone
  // §14 ground pathing and §2 grid.js follow §21.15; §20.3 pushes follow §21.13
});

test('batch 6 after 0.1.0: the hammer per deployment, 起飞, fenced tiles, bodies, the PR fixes — code and docs agree', async () => {
  // F1: 不死 before 复活, once per deployment (§5.4 = SIM = items/battle.js)
  // (0.2.0: the 复活 answer the knock-out — `death` hooks ahead of 阿戈尔 5 (11) and 不屈 (10), community report on 埃芒加德)
  const { PRIO_REVIVE, PRIO_RESPAWN } = await import('../server/sim/content/items/battle.js');
  const { PRIO_BAND_REVIVE } = await import('../server/sim/content/bands/battle.js');
  assert.ok(PRIO_REVIVE < 0 && PRIO_RESPAWN > PRIO_BAND_REVIVE && PRIO_BAND_REVIVE > 11);
  assert.match(SIM, /坚固维式重锤 — once per deployment/);
  // F2: onBuy = a shop purchase (§6.4 = META)
  assert.match(META, /\| `onBuy`\s+\| after a shop purchase \(`g\.buy` only\)/);
  // F3: the liftoff flag (§5.3 = SIM = buffs.js), blocking and enemy selection (§5.5)
  const { FLAG_KEYS } = await import('../server/sim/buffs.js');
  assert.ok(FLAG_KEYS.includes('liftoff'));
  assert.match(SIM, /camou liftoff` \(/);
  // F4: no ground blocking from a fenced tile (§3 = §5.5 = SIM)
  assert.match(SIM, /blocks no\nground enemy \(PRTS 围墙 \/ 围栏 地形机制/);
  // F5: bodies keep their tile (§5.5 = §18.3 = SIM = Battle)
  const { Battle } = await import('../server/sim/Battle.js');
  for (const f of ['downOn', 'restTile', '_layBody', 'isReservedTile'])
    assert.equal(typeof Battle.prototype[f], 'function', f);
  // PR #2: the dispatcher's item snapshot (§6.4 = META = effectsMeta header)
  assert.match(META, /The equipped-items step walks a snapshot/);
  assert.match(doc('server/match/effectsMeta.js'), /That step walks a snapshot/);
  // PR #7: the manifest shrink guard (ASSETS = DATA = the tool)
  const { parseArgs, shrinkGuard } = await import('../tools/fetch-assets.mjs');
  assert.equal(parseArgs(['--allow-shrink']).allowShrink, true);
  assert.equal(shrinkGuard({ a: { b: 1 } }, { a: {} }, {}).write, false);
  assert.match(doc('docs/ASSETS.md'), /\| `--allow-shrink`\s+\|/);
  assert.match(DATA_MD, /unless `--allow-shrink` \(or `--prune`\) is passed/);
  // CHANGELOG 0.1.1 credits both pull requests
  const log = doc('CHANGELOG.md');
  assert.match(log, /共 32 条，其中 4 条核实后不是问题/);
  assert.match(log, /PR #2 指出/);
  assert.match(log, /PR #7 指出/);
});

test('batch 6 QA residuals: the lock per deployment for borrowers and revives, 起飞 casts, rule 3 for summons, the snapshot timing — code and docs agree', async () => {
  // F1: the lock belongs to the deployment (deploymentOf), its window to the battle (holdsUndying); revives open one
  const IB = await import('../server/sim/content/items/battle.js');
  for (const f of ['holdsUndying', 'reviveNow']) assert.equal(typeof IB[f], 'function', f);
  const items = doc('server/sim/content/items/battle.js');
  assert.match(items, /function deploymentOf\(u\)/);
  assert.ok(
    !/S\.on\('deploy', \(c\) => \{\s*if \(c\.unit !== u \|\| c\.initial\) return;\s*hs\.undyingUsed/.test(items),
    'no per-grant re-arm hook',
  );
  assert.match(doc('server/sim/content/bands/battle.js'), /reviveNow\(battle, c, 'band'\)/); // since 0.2.0 a redeploy, no longer in place
  assert.match(
    doc('server/sim/content/kits/ops/chess_char_4_01-rmixer.js'),
    /if \(holdsUndying\(battle, unit\)\) return;/,
  );
  assert.match(SIM, /坚固维式重锤 — once per deployment: `items\/battle\.js deploymentOf`/);
  assert.ok(!/the carrier's own non-initial `deploy` re-arms it/.test(SIM), 'SIM: the per-grant deploy hook is gone');
  // F3: 卢西恩 / 锏 count only the allies they can hurt — since 0.1.2 (§22.12) the targets of their trigger selection
  // (targetsNear → canTargetAlly, which skips an airborne 起飞 ally for a ground enemy); the player text keeps auras and counters
  assert.match(
    doc('server/sim/content/bosses.js'),
    /cond: \(b\) => targetsNear\(b, e, LUCIEN_AOE_RADIUS\)\.length > 0/,
  );
  assert.match(
    doc('server/sim/content/enemies/leaders.js'),
    /const inR = \(b, e, s\) => targetsNear\(b, e, [^\n]*\)\.length > 0/,
  );
  assert.match(doc('server/sim/targeting.js'), /if \(f\.liftoff && evadesGround\(e, a\)\) return false;/);
  // F5: rule 3 counts every board piece's home, removed or not
  const battleSrc = battleText();
  assert.match(
    battleSrc,
    /a\.uid != null && \(a\.kind === 'op' \|\| a\.kind === 'token'\) && a\.homeR === r && a\.homeC === c/,
  );
  assert.match(
    SIM,
    /the piece on the field or not — a summon leaves its home free only once it has expired or been\nkilled/,
  );
  // PR #2: the pairs are taken before the first item runs (code = header = META = §6.4 = §21.25)
  assert.match(doc('server/match/effectsMeta.js'), /const pairs = \[\];/);
  assert.match(doc('server/match/effectsMeta.js'), /every \[holder, item\] pair, taken before the first item runs/);
  assert.match(META, /every\n\[holder, item\] pair, taken before the first item runs/);
  // CHANGELOG 0.1.1
  const log = doc('CHANGELOG.md');
  assert.match(log, /被击倒再部署或被 M3茧甲、埃芒加德复活后又能锁血/);
  assert.match(log, /娜仁图亚策略下萨尔贡干员借给周围干员的坚固维式重锤同样每次部署锁血一次/);
  assert.match(log, /卢西恩、锏不会再因为身边只有起飞的蒂比就放出打不到人的范围技能/);
  assert.match(log, /倒在已消失的召唤物（如浊心斯卡蒂的海嗣）初始位置上的干员会回到自己的初始位置躺下/);
});

test('突变细胞 after the WA merge: the carrier is destroyed, its new operator is gained into the 整备区 — code and every doc agree', async () => {
  // the evidence: the two official videos, PRTS, the pull request
  // the WA wording (the new operator on the carrier's tile, the tile counting for a merge) is gone everywhere
  assert.match(META, /never onto the carrier's tile/);
  assert.ok(!/one tier higher, max 6, on the carrier's tile/.test(META), 'META: the built-in line follows the rule');
  assert.ok(!/counts with its own tile/.test(META), 'META: the merge line follows the rule');
  assert.match(DATA.items.chess_item_5_08_e_a.note, /进入整备区，需要重新部署/);
  // the code: a destroy, then a gain through acquireChess; _mergeChess has no carrier-tile option left
  const PS = playerText();
  const { PlayerState } = await import('../server/match/PlayerState.js');
  assert.equal(PlayerState.prototype.transformChess.length, 2, 'transformChess(piece, newId)');
  assert.equal(PlayerState.prototype._mergeChess.length, 2, '_mergeChess(baseId, incoming)');
  assert.ok(!/fromKey|returnItems/.test(PS), 'no fromKey / returnItems left in PlayerState');
  assert.match(PS, /const np = this\.acquireChess\(newId, \{ source: 'transform' \}\);/);
  assert.ok(!/fromKey/.test(doc('server/match/audit.js')), "audit.js: no exception for a transformed carrier's tile");
});

test('the deliberate trigger deviation: six 重装 skills DEFAULT in the builder', () => {
  // the builder's table is per operator charId and skill (灰毫 S1 is the generic skcom_atk_up[3]; the seasons reuse chess
  // ids for other operators) and the data follows it
  assert.match(
    doc('tools/build-data.mjs'),
    /import \{ createOfficialUnitBuilders \} from '\.\.\/server\/plugins\/officialUnitBuilder\.js'/,
  );
  const bd = doc('server/plugins/officialUnitBuilder.js');
  assert.match(bd, /const TRIGGER_DEVIATIONS = Object\.freeze\(\{/);
  for (const k of [
    "char_4137_udflow: { skchr_udflow_2: 'DEFAULT' },",
    "char_107_liskam: { skchr_liskam_2: 'DEFAULT' },",
    "char_431_ashlok: { 'skcom_atk_up[3]': 'DEFAULT', skchr_ashlok_2: 'DEFAULT' },",
    "char_4039_horn: { skchr_horn_2: 'DEFAULT', skchr_horn_3: 'DEFAULT' },",
    "char_2026_yu: { skchr_yu_2: 'SKILL_RANGE' },",
  ])
    assert.ok(bd.includes(k), k);
  for (const id of ['chess_char_1_04_b', 'chess_char_2_18_b', 'chess_char_5_08_b']) {
    for (const s of DATA.chess[id].skills.filter(
      (x) => x.trigger.rawRule === 'TAKE_DAMAGE' && x.trigger.rule === 'DEFAULT',
    ))
      assert.ok(bd.includes(s.skillId), `${id} ${s.skillId}`);
  }
  // PR #12's kit line stays (雷蛇 S2; 深巡 S2 dropped its own in 0.2.0 and reads its data's ACTIVE_RANGE, the owner's
  // decision of 2026-10-05); the comments give this reason, not the community summary
  const t1 = tierSources(1).map(doc).join('\n');
  assert.equal((t1.match(/trigger: 'DEFAULT',/g) || []).length, 1, "PR #12's kit line left (雷蛇 S2)");
  assert.ok(!/offensive skills activate when an enemy is in their skill range/.test(t1));
  assert.ok(!/documented for skillIndex 0/.test(t1));
  assert.match(DATA_MD, /a deliberate deviation, `tools\/build-data\.mjs TRIGGER_DEVIATIONS`, DESIGN §21\.29/);
  assert.match(SIM, /the six of DESIGN §21\.29/);
  assert.match(
    doc('CHANGELOG.md'),
    /深巡、雷蛇的二技能，号角的二、三技能，灰毫的一、二技能改为攻击范围内有敌人时就释放/,
  );
});

test("干员战斗语音: the manifest data, the official priorities, and only a tap's 选中干员 speaks outside battle", async () => {
  const { VOICE_PRIORITY, VOICE_COOLDOWN_MS, resultVoiceSlot } = await import('../public/js/audio.js');
  const manifest = JSON.parse(readFileSync(join(ROOT, 'data/assets.json'), 'utf8'));
  const voice = manifest.audio?.voice ?? {};
  const charIds = Object.keys(voice);
  assert.ok(charIds.length >= 100, `${charIds.length} operators carry official battle voice`);
  assert.equal(manifest.stats.voiceChars, charIds.length, 'stats.voiceChars counts them');
  // one operator carries every slot a battle can play — and none of the prep-only ones (plan.mjs VOICE_BATTLE_SLOTS):
  // 干员报到 / 编入队伍 / 任命队长 are never requested by the client, so planning them only made every `npm run assets`
  // download 360 files (19.3 MB, one per operator and slot) nobody hears. `--voice-all` brings the complete set back.
  const slots = [
    'start',
    'faceEnemy',
    'select',
    'place',
    'skill1',
    'skill2',
    'skill3',
    'skill4',
    'resultFour',
    'resultThree',
    'resultTwo',
    'resultLose',
  ];
  const prepOnly = ['gacha', 'squad', 'squadFirst'];
  const lines = [];
  const walk = (x) => {
    if (typeof x === 'string') lines.push(x);
    else if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') Object.values(x).forEach(walk);
  };
  // 拜松 likewise has no CN_028 in the updated Windows client's voice packs or charword entries.
  const SOURCE_GAPS = { char_348_ceylon: ['skill4'], char_325_bison: ['skill4'] };
  for (const id of charIds) {
    for (const s of slots) if (!SOURCE_GAPS[id]?.includes(s)) assert.ok(voice[id][s], `${id}.${s}`);
    for (const s of prepOnly) assert.equal(voice[id][s], undefined, `${id}.${s} is not planned by default`);
    walk(voice[id]);
  }
  // a battle slot usually carries several lines (选中干员 / 部署 have two), so the battle set alone stays well above 10 each
  assert.ok(lines.length >= charIds.length * 10, `${lines.length} voice lines for ${charIds.length} operators`);
  for (const u of lines) assert.match(u, /^\/assets\/audio\/voice\/cn\/char_[^/]+\/cn_\d+\.mp3$/);
  // the official scheduling numbers (audio_data.json battleVoice.voiceTypeOptions)
  assert.equal(VOICE_PRIORITY.start, 100);
  assert.equal(VOICE_PRIORITY.faceEnemy, 90);
  assert.equal(VOICE_PRIORITY.skill1, 70);
  assert.equal(VOICE_PRIORITY.place, 20);
  assert.equal(VOICE_PRIORITY.select, 10);
  assert.equal(VOICE_COOLDOWN_MS.skill1, 10000);
  assert.equal(VOICE_COOLDOWN_MS.faceEnemy, 3000);
  assert.equal(VOICE_COOLDOWN_MS.select, 0, 'official FOCUS_CHAR cooldown 0 (1.5 s until 0.2.2)');
  assert.equal(resultVoiceSlot({ perfect: true }), 'resultThree');
  // the docs
  assert.match(doc('docs/ASSETS.md'), /\| 干员战斗语音\s+\|/);
  assert.match(doc('docs/ASSETS.md'), /voiceChars/);
  // 0.2.2: the Japanese dub beside the Chinese one (audio.voiceJp, settings 语音语言, the full zip's switch)
  assert.equal(
    Object.keys(manifest.audio?.voiceJp ?? {}).length,
    charIds.length,
    'every voiced operator has its JP tree',
  );
  assert.equal(manifest.stats.voiceJpChars, charIds.length);
  assert.match(doc('docs/ASSETS.md'), /voiceJp: \{ \[charId\]: \{ …the slots of `voice` \} \}/);
  assert.match(doc('docs/DEPLOY.md'), /`FULL_ZIP_JP_VOICE`[^\n]*when set to `false`/);
  assert.match(doc('docs/ASSETS.md'), /voiceEn\?: \{ \[charId\]: \{ …the slots of `voice` \} \}/);
  assert.match(doc('docs/ASSETS.md'), /voiceNativeLangType\?: \{ \[charId\]:/);
  assert.match(doc('docs/DEPLOY.md'), /`FULL_ZIP_OPTIONAL_VOICE`/);
  assert.match(doc('docs/DEPLOY.md'), /5,712 files \/ ~169 MB \/ ~157 MB zipped/);
  assert.match(SIM, /\['engage', id\]/);
  // the code: every slot the client asks for comes from a running battle's own stream — the three prep-only lines
  // (干员报到 / 编入队伍 / 任命队长) are never requested — except 选中干员, the detail panel's line on every tap of an
  // operator, in every phase (0.2.2: the owner's request of 2026-10-08)
  const panel = doc('public/js/ui/detailPanel.js');
  const game = doc('public/js/screens/game.js');
  for (const [name, src] of [
    ['audio.js', doc('public/js/audio.js')],
    ['game.js', game],
    ['detailPanel.js', panel],
  ]) {
    assert.ok(!/voice\([^)]*'(gacha|squad|squadFirst)'/.test(src), `${name}: no prep slot is played`);
  }
  assert.match(panel, /const selectKey = voice && detail\?\.type === 'chess'/);
  assert.match(game, /voice=\$\{true\}/);
  assert.match(game, /audio\.voice\(\s*charId,\s*resultVoiceSlot\(/);
});
