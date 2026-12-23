// App-owned declarative trait runtime. Loaded only for sets carrying operatorTraits.
// Kept outside /sim and /shared so legacy content identities retain their exact bytes.
// Its source hash is pinned in each participating record by the content builder.
const installed = new WeakMap(),
  layerRoutes = new WeakMap();
export async function installOperatorTraits(raw, base = new URL('../../../server/sim/', import.meta.url).href) {
  const [{ Battle }, vocab, support] = await Promise.all([
    import(base + 'Battle.js'),
    import(base + 'content/dsl/vocab.js'),
    import(base + 'content/support/index.js'),
  ]);
  let state = installed.get(Battle);
  if (!state) {
    state = { original: Battle.prototype._setupUnit, table: [] };
    installed.set(Battle, state);
  }
  state.table = Object.values(raw?.garrisons ?? {}).filter((g) => g.operatorTrait);
  if (!state.table.length) {
    Battle.prototype._setupUnit = state.original;
    return;
  }
  // Only the optional loader adapter wraps setup; no vanilla engine file or registry is rewritten.
  Battle.prototype._setupUnit = function (unit, ...args) {
    const kit = state.original.call(this, unit, ...args);
    if (this.contentMode !== 'full' || unit.kind !== 'op' || unit.mem.operatorTraitsInstalled) return kit;
    unit.mem.operatorTraitsInstalled = true;
    const rec = unit.def.raw;
    const input = this.getPlayer(unit.ownerId)?.input?.units?.find((p) => p.uid === unit.uid);
    if (input?.bountyBonus) support.passiveBuff(this, unit, 'currency:bounty', support.directMods(input.bountyBonus));
    if (input?.commerceBonus > 0)
      support.passiveBuff(
        this,
        unit,
        'currency:commerce',
        support.directMods({ atk: input.commerceBonus, hp: input.commerceBonus }),
      );
    for (const g of state.table) {
      const tr = g.operatorTrait;
      if (tr.charId !== unit.def.charId || tr.elite !== !!rec.isGolden) continue;
      if (tr.pluginId === 'currency-roster-test') installRosterTrait(this, unit, support, input);
      installTrait(this, unit, tr, vocab, support.unitBonds(unit));
    }
    return kit;
  };
}

// Route only lowered trait actions through garrison provenance. The real Battle remains the DSL budget key;
// ordinary plugin actions and all engine callbacks retain their original receiver and reason.
function traitLayerRoute(battle, unit, pluginId, bond) {
  let routes = layerRoutes.get(battle);
  if (!routes) {
    routes = new Map();
    layerRoutes.set(battle, routes);
    const add = battle.addLayers;
    battle.addLayers = function (playerId, id, n, reason, opts = {}) {
      const route = routes.get(id);
      if (route && opts.source === route.unit && reason === `plugin:${route.pluginId}`) {
        return add.call(this, playerId, route.bond, n, 'garrison', opts);
      }
      return add.call(this, playerId, id, n, reason, opts);
    };
  }
  const key = `@operatorTrait:${routes.size}`;
  routes.set(key, { unit, pluginId, bond });
  return key;
}

function onField(u) {
  return !!(u && u.alive && !u.hidden && !u.removed && (u.side === 'enemy' || u.deployed));
}

/** Per holder, action node and bond; survives redeployment, discarded with the Battle. [ASSUMED] */
function installTrait(battle, unit, trait, v, ownBonds) {
  const spec = trait.spec;
  const env = {
    bb: unit.def.skill?.bb ?? {},
    chess: unit.def.raw,
    def: unit.def,
    pluginId: trait.pluginId,
    budget: spec.budget ?? v.DEFAULT_BUDGET,
    spec,
  };
  const lower = (value) => {
    if (Array.isArray(value))
      return value.flatMap((x) => {
        if (x?.layers?.bond === 'selfActive')
          return ownBonds.map((bond) => lower({ ...x, layers: { ...x.layers, bond, activeOnly: true } }));
        return [lower(x)];
      });
    if (!value || typeof value !== 'object') return value;
    const out = Object.fromEntries(Object.entries(value).map(([k, x]) => [k, lower(x)]));
    if (out.layers && (out.layers.maxPerBattle !== undefined || out.layers.activeOnly)) {
      const body = out.layers,
        amount = body.amount,
        cap = body.maxPerBattle ?? Infinity,
        activeOnly = body.activeOnly,
        bond = body.bond;
      let used = 0;
      delete body.maxPerBattle;
      delete body.activeOnly;
      Object.defineProperty(body, 'amount', {
        enumerable: true,
        get() {
          if (activeOnly && !battle.getPlayer(unit.ownerId)?.bonds[bond]?.active) return 0;
          const n = Math.max(0, Math.min(amount, cap - used));
          // [ASSUMED] Reserve base grants before re-entry; garrison amplification is extra, then the engine caps at 999.
          // DSL charges the action before reading its amount.
          used += n;
          return n;
        },
      });
    }
    if (out.layers) out.layers.bond = traitLayerRoute(battle, unit, trait.pluginId, out.layers.bond);
    return out;
  };
  for (const original of spec.talents ?? []) {
    const entry = lower(original);
    const { element, targetOnField, selfOnField, ...conditions } = entry.if ?? {};
    const accepts = (ctx) =>
      (element === undefined || ctx?.element === element) &&
      (targetOnField === undefined || onField(ctx?.target) === targetOnField) &&
      (selfOnField === undefined || onField(unit) === selfOnField);
    entry.if = conditions;
    if (entry.when === 'elementBurst') {
      let last = -Infinity,
        seq = unit.deploySeq;
      battle.on(
        'elementBurst',
        (ctx) => {
          if (seq !== unit.deploySeq) {
            seq = unit.deploySeq;
            last = -Infinity;
          }
          if (!accepts(ctx)) return;
          const rt = v.makeRuntime(battle, unit, env, ctx);
          const cd = v.resolveValue(entry.cooldown, env, rt);
          // Same epsilon-safe predicate as vocab.tryFire, without changing the vanilla hashed module.
          if ((cd > 0 && battle.time - last < cd - 1e-9) || !v.evalCond(conditions, rt)) return;
          if (v.runActions(entry.do, rt)) last = battle.time;
        },
        { owner: unit },
      );
    } else {
      v.installTrigger(entry, battle, unit, env);
    }
  }
}

// Currency roster traits use the same deterministic runtime in client and server battles.
function installRosterTrait(b, u, S, input) {
  const id = Number(u.def.charId.slice(-3)),
    k = u.def.raw.isGolden ? 2 : 1;
  const pid = u.ownerId;
  if (id === 7 && input?.rosterFuel) S.passiveBuff(b, u, 'currency:fuel', { ...input.rosterFuel });
  const ally = (a) => a?.kind === 'op' && a.ownerId === pid && onField(a);
  const adjacent = (a, x) => Math.abs(a.tileR - x.tileR) + Math.abs(a.tileC - x.tileC) === 1;
  const front = (a) => {
    const [r, c] = S.frontTile(u);
    return ally(a) && a.tileR === r && a.tileC === c;
  };
  const on = (name, fn) =>
    b.on(
      name,
      (ctx) => {
        if (onField(u)) fn(ctx);
      },
      { owner: u },
    );
  if (input?.rosterTrial) installRosterTrial(b, u, S, id, on);
  function grant(target, amount, limit = Infinity) {
    let cap = limit * k;
    if (Number.isFinite(cap))
      for (const mate of b.allyUnits) {
        if (ally(mate) && mate.def.charId === 'char_x_currency_roster_test_016' && adjacent(target, mate))
          cap += mate.def.raw.isGolden ? 14 : 7;
      }
    S.gainLayers(b, {
      playerId: pid,
      bonds: [...new Set([...S.unitBonds(target), ...(target.def.bonds ?? [])])],
      n: amount * k,
      cap,
      capKey: 'currency:' + u.id + ':' + id,
      source: target,
      reason: 'garrison',
    });
  }
  const total = () => S.unitBonds(u).reduce((sum, x) => sum + S.bondLayers(b, pid, x), 0);
  const cloud = () => Math.floor(S.bondLayers(b, pid, 'bond_x_currency_protocol_high_cloud_quintet') / (4 - k));
  const mods = {
    6: () => ({ spRecoveryFlat: (total() * k) / 100 }),
    12: () => ({ atkPct: cloud() / 100 }),
    20: () => ({ aspd: Math.floor(total() / (3 - k)) }),
    25: () => ({ hpPct: cloud() / 100 }),
    27: () => ({ batPct: -(k + 1) * 0.1 * S.itemsOf(u).length }),
    36: () => ({ hpPct: cloud() / 100 }),
    37: () => ({ blockCnt: S.itemsOf(u).length }),
    49: () => ({ aspd: cloud() }),
  }[id];
  if (mods) {
    const update = () => b.addBuff(u, { key: 'currency:roster:' + id, refresh: 'replace', mods: mods() });
    b.on('deploy', ({ unit }) => {
      if (unit === u) update();
    });
    on('battleStart', update);
    if (id !== 27 && id !== 37)
      on('layerGain', (ev) => {
        if (ev.playerId === pid)
          b.after(0, () => {
            if (onField(u)) update();
          });
      });
  }
  switch (id) {
    case 8:
      on('kill', ({ killer, victim }) => {
        if (victim.side === 'enemy' && front(killer)) grant(killer, 2, 32);
      });
      break;
    case 11:
      on('layerGain', (ev) => {
        if (ev.playerId === pid && ev.n > 0 && front(ev.source)) ev.n += k;
      });
      break;
    case 13:
      on('skillStart', ({ unit }) => {
        if (ally(unit) && adjacent(u, unit)) grant(u, S.itemsOf(unit).length ? 2 : 1, 16);
      });
      break;
    case 14:
      on('battleEnd', () => {
        for (const a of b.allyUnits) if (ally(a)) grant(a, 2);
      });
      break;
    case 15:
      on('kill', ({ killer, victim }) => {
        if (killer === u && victim.side === 'enemy') grant(u, 1, 16);
      });
      break;
    case 23:
      b.on('battleStart', () => {
        const target = b.allyUnits.find(front);
        if (target && onField(u))
          b.on('skillStart', ({ unit }) => {
            if (unit === target && ally(target)) grant(target, 1, 6);
          });
      });
      break;
    case 42:
    case 47:
      on('skillStart', ({ unit }) => {
        if (unit === u) grant(u, id === 42 ? 2 : 1, id === 42 ? 4 : 1);
      });
      break;
    // The combat kit owns the effect targets and weakness events. Never substitute a kill for a break.
    case 1:
      on('currencyDotTrigger', (ev) => {
        if (ev.unit === u)
          ev.multiplier +=
            (Math.floor(S.bondLayers(b, pid, 'bond_x_currency_protocol_damage_over_time') / 5) * k) / 100;
      });
      break;
    case 4:
      on('currencySkillTarget', (ev) => {
        if (ev.unit === u)
          b.addBuff(ev.target, {
            key: 'currency:xueyi:' + u.uid,
            refresh: 'replace',
            duration: ev.duration,
            mods: { dmgTakenMul: 1 + (Math.floor(total() / 5) * k) / 100 },
          });
      });
      break;
    case 29:
      on('currencyBreak', (ev) => {
        if (S.inRange(u, ev.target)) grant(u, 1, 8);
      });
      break;
    case 40:
      on('currencyBreak', (ev) => {
        if (ev.source === u) {
          b.heal(u, u, (u.s.atk * (1 + k)) / 10, { self: true });
          grant(u, 1, 4);
        }
      });
      break;
    case 55:
      for (const event of ['currencyBreak', 'death'])
        on(event, (ev) => {
          if ((ev.target ?? ev.unit)?.mem?.duelOwner === u) grant(u, 1, 1);
        });
      break;
  }
}

// Test rooms use provisional combat events until the dedicated kits and the
// toughness systems supply these events. No kill-as-break fallback.
function installRosterTrial(b, u, S, id, on) {
  const targets = () => b.enemies.filter((e) => onField(e) && S.inRange(u, e));
  if (id === 1) {
    const dots = new Map();
    on('attack', ({ attacker, targets: hit }) => {
      if (attacker !== u) return;
      for (const target of hit) {
        const end = b.time + 2;
        dots.set(target, end);
        for (const delay of [1, 2])
          b.after(delay, () => {
            if (dots.get(target) !== end) return;
            if (onField(target)) b.dealDamage({ source: u, target, type: 'arts', amount: u.s.atk, tags: ['dot'] });
            if (delay === 2) dots.delete(target);
          });
      }
    });
    on('skillStart', ({ unit }) => {
      if (unit !== u) return;
      const trigger = b.emit('currencyDotTrigger', { unit: u, multiplier: 1 });
      for (const target of targets()
        .filter((x) => dots.has(x))
        .slice(0, 3))
        b.dealDamage({ source: u, target, type: 'arts', amount: u.s.atk * trigger.multiplier, tags: ['dot'] });
    });
  }
  if (![4, 40, 55].includes(id)) return;
  function reduce(target, n) {
    if (!onField(target) || target.side !== 'enemy' || target.mem.rosterBrokenUntil > b.time) return;
    target.mem.rosterToughness = (target.mem.rosterToughness ?? 100) - n;
    if (target.mem.rosterToughness > 0) return;
    target.mem.rosterBrokenUntil = b.time + 5;
    target.mem.rosterToughness = 100;
    b.emit('currencyBreak', { source: u, target });
    delete target.mem.duelOwner;
  }
  on('attack', ({ attacker, targets: hit }) => {
    if (attacker === u) for (const e of hit) reduce(e, id === 4 ? 20 : 10);
  });
  if (id === 4)
    on('skillStart', ({ unit }) => {
      if (unit === u)
        for (const target of targets()) {
          b.emit('currencySkillTarget', { unit, target, duration: 3 });
          reduce(target, 1000);
        }
    });
  if (id === 55)
    on('skillStart', ({ unit }) => {
      if (unit !== u) return;
      const target = targets()[0];
      if (!target) return;
      for (const e of b.enemies) if (e.mem.duelOwner === u) delete e.mem.duelOwner;
      target.mem.duelOwner = u;
      const end = (target.mem.duelExpiry = b.time + 20);
      b.after(20, () => {
        if (target.mem.duelExpiry === end) delete target.mem.duelOwner;
      });
    });
}
