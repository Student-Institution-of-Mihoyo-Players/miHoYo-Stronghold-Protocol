import { dir, kit } from 'sp:sdk@1';

const ID = 'plugin:hsr-luocha';
const bondsOf = (u) => u.def?.bonds ?? u.def?.raw?.bonds ?? [];
const present = (u) => u.alive && u.deployed && !u.hidden;

// Control statuses and stat reductions of the engine's status catalogue.
const NEGATIVE = new Set(
  (
    'stun freeze cold sleep slow sluggish bind fragile artsFragile physFragile elemFragile silence fear tremble ' +
    'disarm levitate groundbind palsy weaken aspdDown defDown resDown attract'
  ).split(' '),
);

/** The engine only classifies debuffs on enemies. On an ally: control, DoT and whatever an enemy put there. */
function isDebuff(buff) {
  if (buff.tags.some((tag) => tag === 'dot' || tag === 'periodic' || tag === 'debuff')) return true;
  if (buff.tags.includes('notDebuff')) return false;
  return NEGATIVE.has(buff.status) || buff.source?.side === 'enemy';
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_luocha_one', (bb, chess) => {
    const threshold = kit.num(bb?.hp_ratio, 0.5);
    const rescueScale = kit.num(bb?.rescue_scale, 1);
    const rescueSp = kit.num(bb?.rescue_sp, 10);
    const healScale = kit.num(bb?.attack_heal_scale, 0.1);
    const interval = kit.num(bb?.attack_heal_interval, 0.4);
    const layerGain = chess?.isGolden ? 2 : 1;
    const layerCap = chess?.isGolden ? 12 : 6;

    // Every callback spends the plugin's action budget, so each listener exists only while it can act.
    function listener(battle, name, fn) {
      let on = false;
      return (want) => {
        if (want === on) return;
        on = want;
        if (want) battle.on(name, fn);
        else battle.off(name, fn);
      };
    }

    function rescue(battle, unit, target) {
      battle.heal(unit, target, unit.s.atk * rescueScale);
      // [ASSUMED] The latest debuff goes first.
      let latest = null;
      for (const buff of target.buffs) if (isDebuff(buff) && (!latest || buff.seq > latest.seq)) latest = buff;
      if (latest) battle.removeBuff(target, latest);
      kit.giveSp(unit, rescueSp, 'talent');
      battle.fx('heal', { x: target.x, y: target.y, id: target.id });
    }

    /** The operator in front carries the trait for the rest of the battle, whatever happens to Luocha. */
    function grantTrait(battle, unit) {
      if (!present(unit)) return;
      const [row, col] = dir.offsetTile(unit.tileR, unit.tileC, 0, 1, unit.dir);
      const holder = battle.allyUnits.find((a) => a.kind === 'op' && present(a) && a.tileR === row && a.tileC === col);
      if (!holder) return;
      const gained = new Map();
      battle.on(
        'skillStart',
        (ctx) => {
          if (ctx.unit !== holder) return;
          const bonds = battle.getPlayer(holder.ownerId)?.bonds ?? {};
          for (const id of bondsOf(holder)) {
            const room = layerCap - (gained.get(id) ?? 0);
            if (!bonds[id]?.active || room <= 0) continue;
            const added = battle.addLayers(holder.ownerId, id, Math.min(layerGain, room), ID, { source: holder });
            if (added > 0) gained.set(id, (gained.get(id) ?? 0) + added);
          }
        },
        { owner: holder },
      );
    }

    return {
      skill: {
        kind: 'duration',
        // [ASSUMED] Waits for an injured ally in range, independently of the basic attack timer.
        trigger: 'SEARCH',
        heal: true,
        endCooldown: kit.num(bb?.end_cooldown, 10),
        onStart({ unit }) {
          unit.mem.luochaRescue(true);
          unit.mem.luochaFlower(true);
        },
        onEnd({ unit }) {
          unit.mem.luochaFlower(false);
        },
      },
      install(battle, unit) {
        const healedAt = new Map();
        // One event per attack, however many targets or hits it has.
        unit.mem.luochaFlower = listener(battle, 'attack', ({ attacker }) => {
          if (!present(unit) || attacker?.side !== 'ally' || !attacker.alive) return;
          if (battle.time - (healedAt.get(attacker.id) ?? -Infinity) < interval - 1e-6) return;
          if (!kit.alliesInGridOf(battle, unit).includes(attacker)) return;
          healedAt.set(attacker.id, battle.time);
          battle.heal(unit, attacker, unit.s.atk * healScale);
        });
        // Once per battle until his next cast, redeployments included.
        const listen = (unit.mem.luochaRescue = listener(battle, 'hpChanged', ({ target, delta }) => {
          if (!(delta < 0) || target.side !== 'ally' || target.kind !== 'op' || !present(unit)) return;
          // At 0 HP the loss was lethal: the heal must not save the target.
          if (!target.alive || !(target.hp > 0) || target.hpRatio >= threshold) return;
          // [ASSUMED] Someone who cannot be healed by others does not use up the rescue.
          if (target !== unit && (target.s.flags.noHeal || target.profile?.noHeal)) return;
          if (!kit.alliesInGridOf(battle, unit).includes(target)) return;
          // Closed first: the heal must not start a second rescue.
          listen(false);
          rescue(battle, unit, target);
        }));
        listen(true);
        battle.on('battleStart', () => grantTrait(battle, unit), { owner: unit });
      },
    };
  });
}
