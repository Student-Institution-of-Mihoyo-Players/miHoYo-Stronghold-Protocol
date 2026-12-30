// Browser-only, read-only combat accounting, on the page or inside the simulation Worker (plugin rooms). No event
// history, and nothing is sent to the server.
export const DAMAGE_TYPES = Object.freeze(['phys', 'arts', 'true', 'elemental']);

/**
 * The part ids of each breakdown. `type` is the engine's damage type; the other four are the design archive's damage
 * tag categories (途径 / 来源 / 攻击方式 / 机制). A hit has at most one tag per category: `other` (or `normal`, the
 * ordinary formula, for 机制) takes the rest, so the parts of every category add up to the row's total.
 */
export const DAMAGE_CATEGORIES = Object.freeze({
  type: DAMAGE_TYPES,
  route: Object.freeze(['basic', 'skill', 'talent', 'other']),
  origin: Object.freeze(['character', 'summon', 'bond', 'other']),
  reach: Object.freeze(['melee', 'ranged', 'other']),
  mechanic: Object.freeze(['normal', 'dot', 'break', 'superBreak', 'elation', 'true', 'hpLoss']),
});
export const HEALING_PARTS = Object.freeze(['heal', 'regen']);
/** Seconds of battle time between two meter snapshots a Worker sends (the panel redraws every 250 ms). [ASSUMED] */
export const COMBAT_SNAPSHOT_SECONDS = 0.25;

/**
 * Tags of hits whose damage a 天赋 text states outright. Only these are 天赋 damage; a hit that merely comes from
 * something other than an attack or a skill is not. `talent` is the tag new kits use, the others predate it: March 7th's
 * counter, Trailblazer's extra train impact and the departure blast of Castorice's Pollux.
 */
const TALENT_TAGS = Object.freeze(['talent', 'march:counter', 'trailblazer_impact', 'deathburst']);
const CATEGORY_IDS = Object.freeze(Object.keys(DAMAGE_CATEGORIES));
const positive = (n) => (Number.isFinite(n) && n > 0 ? n : 0);
const zeros = (ids) => Object.fromEntries(ids.map((id) => [id, 0]));
const emptyDamage = () => Object.fromEntries(CATEGORY_IDS.map((c) => [c, zeros(DAMAGE_CATEGORIES[c])]));
const emptySplit = () => ({ damage: emptyDamage(), taken: emptyDamage(), healing: zeros(HEALING_PARTS) });
/** `types` is the split's own `damage.type` object: one set of numbers under both names. */
const emptyTotals = () => {
  const split = emptySplit();
  return { damage: 0, healing: 0, taken: 0, types: split.damage.type, split };
};
function addDamage(into, from) {
  for (const c of CATEGORY_IDS) for (const id of DAMAGE_CATEGORIES[c]) into[c][id] += from?.[c]?.[id] || 0;
}
function addTotals(into, from) {
  into.damage += from.damage;
  into.healing += from.healing;
  into.taken += from.taken || 0;
  addDamage(into.split.damage, { ...from.split?.damage, type: from.types });
  addDamage(into.split.taken, from.split?.taken);
  for (const id of HEALING_PARTS) into.split.healing[id] += from.split?.healing?.[id] || 0;
}

/** Rules of the archive's formulas page: the mechanic tag picks the formula, no mechanic tag = ordinary damage. */
function mechanicOf(dmg, tags) {
  if (tags.includes('hpLoss')) return 'hpLoss';
  if (tags.includes('hsr:superBreak')) return 'superBreak';
  if (tags.includes('hsr:break')) return 'break';
  if (tags.includes('dot') || tags.includes('periodic')) return 'dot';
  if (tags.includes('elation')) return 'elation';
  return dmg?.type === 'true' ? 'true' : 'normal';
}

/**
 * 近战 / 远程. The engine marks an enemy's shot (`isProjectile`) but calls every other attack MELEE, allied ranged ones
 * included, so an attack without its own mark takes the attacker's: an operator's position, an enemy's `applyWay`.
 */
function reachOf(dmg, by) {
  let way = dmg?.applyWay;
  if (way === 'MELEE' && dmg.isAttack && (by?.def?.position === 'RANGED' || by?.def?.applyWay === 'RANGED'))
    way = 'RANGED';
  return way === 'MELEE' ? 'melee' : way === 'RANGED' ? 'ranged' : 'other';
}

/**
 * One hit's part in every category. 普攻 / 技能 / 天赋 are kinds of attack damage, and the archive says DoT, Break and
 * True DMG are none, so those have no route. Equipment and terrain have no tag in the archive and stay `other`, and so
 * does an enemy's hit in 来源: that category only tells the player's own sources apart.
 *
 * `type` is the engine's calculation type. Its `true` means "skips DEF and RES", which Break and Super Break use too, so
 * the panel shows it as 其他. Real True DMG is the 机制 part `true`: that type without a mechanic tag.
 */
export function classifyDamage({ source = null, credit = null, type, dmg = null } = {}) {
  const tags = Array.isArray(dmg?.tags) ? dmg.tags : [];
  const by = source || credit;
  const bond = tags.some((tag) => String(tag).startsWith('bond:'));
  const foreign = bond || tags.includes('item') || !by;
  const mechanic = mechanicOf(dmg, tags);

  let route = 'other';
  if (!foreign && (mechanic === 'normal' || mechanic === 'elation')) {
    if (dmg?.isAttack || tags.includes('funnel')) route = dmg?.isSkill ? 'skill' : 'basic';
    else if (!tags.includes('skill') && tags.some((tag) => TALENT_TAGS.includes(tag))) route = 'talent';
    else if (dmg?.isSkill || tags.includes('skill') || tags.includes('enemyAbility')) route = 'skill';
  }

  let origin = 'other';
  if (bond) origin = 'bond';
  else if (by?.side === 'ally' && !tags.includes('item')) origin = by.kind === 'token' ? 'summon' : 'character';

  return {
    type: DAMAGE_TYPES.includes(type) ? type : 'true',
    route,
    origin,
    reach: reachOf(dmg, by),
    mechanic,
  };
}

function operatorOf(source) {
  const seen = new Set();
  while (source && source.kind === 'token' && source.ownerUnit && !seen.has(source)) {
    // loop-cap: distinct units in the ownerUnit chain
    seen.add(source);
    source = source.ownerUnit;
  }
  return source?.side === 'ally' && source.ownerId != null && (source.kind === 'op' || source.kind === 'token')
    ? source
    : null;
}

/** Attach before the first tick, including silent catch-up. The simulation's own counters define effective HP loss. */
export function trackCombat(battle) {
  const rows = new Map();
  const damageMarks = new WeakMap();
  const takenMarks = new WeakMap();
  for (const u of battle.allyUnits || []) {
    damageMarks.set(u, positive(u.stats?.dmg));
    takenMarks.set(u, positive(u.stats?.taken));
  }
  /** What `counter` of `unit` grew by since the last call. */
  const growth = (marks, unit, counter) => {
    const total = positive(unit.stats?.[counter]);
    const delta = positive(total - (marks.get(unit) || 0));
    marks.set(unit, total);
    return delta;
  };
  function rowOf(source) {
    const u = operatorOf(source);
    if (!u) return null;
    const key = JSON.stringify([u.ownerId, u.uid != null ? `uid:${u.uid}` : `unit:${u.id}:${u.defId}`]);
    if (!rows.has(key))
      rows.set(key, {
        key,
        ownerId: u.ownerId,
        uid: u.uid,
        defId: u.defId,
        name: u.name,
        kind: u.kind,
        // B6: retain the effective body just like snapshot.unitInfo; defId alone is the original chess id.
        picture: {
          charId: u.def?.charId,
          isGolden: !!u.def?.golden,
          assets: { avatar: u.def?.avatar ?? u.def?.charId },
        },
        ...emptyTotals(),
      });
    return rows.get(key);
  }
  for (const u of battle.allyUnits || []) rowOf(u);
  const record = (into, parts, amount) => {
    for (const c of CATEGORY_IDS) into[c][parts[c]] += amount;
  };
  // Runs before gameplay damaged handlers can cause nested damage. This also sees loseHp and silent DoT.
  // Element gauge fill changes stats.elem, never stats.dmg, so it cannot inflate HP damage.
  const onDamaged = (hit) => {
    const { source, credit, target } = hit;
    const src = credit || source;
    let parts = null;
    if (src?.side === 'ally') {
      const delta = growth(damageMarks, src, 'dmg');
      const row = delta ? rowOf(src) : null;
      if (row) {
        parts = classifyDamage(hit);
        row.damage += delta;
        record(row.split.damage, parts, delta);
      }
    }
    if (target?.side !== 'ally') return;
    const delta = growth(takenMarks, target, 'taken');
    if (!delta) return;
    parts ??= classifyDamage(hit);
    // 生命损失不算伤害 (archive): a unit's own HP cost or drain is not damage it took.
    const row = parts.mechanic === 'hpLoss' ? null : rowOf(target);
    if (!row) return;
    row.taken += delta;
    record(row.split.taken, parts, delta);
  };
  const damagedHook = battle.on('damaged', onDamaged, { priority: Number.MAX_VALUE });
  // The heal hook is before mitigation/overheal. The return value is the actual restored HP, including silent regen.
  // battle.heal tells its two forms apart by the argument count, so the call is passed on exactly as it came.
  const heal = battle.heal;
  function wrappedHeal(...args) {
    const actual = heal.apply(this, args);
    const request = args.length === 1 ? args[0] : { ...args[3], source: args[0], target: args[1] };
    // 'restore' sets HP back and is no healing: the simulation's own healing counter skips it too.
    if (request?.target?.side === 'ally' && request.mode !== 'restore' && positive(actual)) {
      const row = rowOf(request.source);
      if (row) {
        row.healing += actual;
        row.split.healing[request.regen || request.mode === 'regen' ? 'regen' : 'heal'] += actual;
      }
    }
    return actual;
  }
  battle.heal = wrappedHeal;
  let stopped = false;
  const read = () => ({
    seconds: positive(battle.time),
    owners: (battle.players || []).map((p) => p.playerId),
    rows: [...rows.values()].map((r) => {
      const copy = { ...r, ...emptyTotals() };
      addTotals(copy, r);
      return copy;
    }),
  });
  // The settings switch turns the meter off mid-battle. Later damage is not counted; rows already taken stay readable.
  read.stop = () => {
    if (stopped) return;
    stopped = true;
    if (typeof battle.off === 'function') battle.off(damagedHook);
    if (battle.heal !== wrappedHeal) return;
    const proto = Object.getPrototypeOf(battle);
    if (proto && proto.heal === heal) delete battle.heal;
    else battle.heal = heal;
  };
  return read;
}

/** Replace each battle's snapshot by ID: switching fields / replaying an evicted replica never adds it twice. */
export function combineCombat(records, ownerId = null) {
  const rows = new Map();
  const elapsed = new Map();
  for (const record of records) {
    const owners = new Set((record.owners || []).filter((id) => ownerId == null || id === ownerId));
    for (const r of record.rows) {
      if (ownerId != null && r.ownerId !== ownerId) continue;
      owners.add(r.ownerId);
      // Keep per-piece records in the collector, but display same-name units together for each player.
      // Distinct definitions (including promoted copies) with the same display name share one row.
      const key = JSON.stringify([r.ownerId, r.kind, r.name || r.defId]);
      let row = rows.get(key);
      if (!row) {
        row = { ...r, key, ...emptyTotals() };
        rows.set(key, row);
      }
      // Use the latest encountered definition for the combined row's portrait.
      Object.assign(row, { defId: r.defId, name: r.name, kind: r.kind, picture: r.picture });
      addTotals(row, r);
    }
    for (const owner of owners) elapsed.set(owner, (elapsed.get(owner) || 0) + positive(record.seconds));
  }
  const list = [...rows.values()]
    .map((r) => {
      const seconds = elapsed.get(r.ownerId) || 0;
      const rate = (n) => (seconds > 0 ? n / seconds : 0);
      return { ...r, seconds, dps: rate(r.damage), hps: rate(r.healing), tps: rate(r.taken) };
    })
    .sort((a, b) => b.damage - a.damage || b.healing - a.healing || a.key.localeCompare(b.key));
  const totals = emptyTotals();
  for (const r of list) addTotals(totals, r);
  return { rows: list, damage: totals.damage, healing: totals.healing, taken: totals.taken, split: totals.split };
}
