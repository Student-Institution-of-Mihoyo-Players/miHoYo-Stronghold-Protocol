import { kit } from 'sp:sdk@1';

const DOT = 'plugin:hsr-jiaoqiu:dot';
const CINDER = 'plugin:hsr-jiaoqiu:cinder';
const SLOW = 'plugin:hsr-jiaoqiu:aspd';

const fielded = (unit) => !!unit?.alive && unit.deployed;

export default function setup(sp) {
  sp.kits.register('char_x_hsr_jiaoqiu_one', (bb) => {
    const duration = Math.max(1, Math.round(kit.num(bb?.duration_sec, 10)));
    const healScale = kit.num(bb?.heal_scale, 0.2);
    const aspd = -Math.abs(kit.num(bb?.aspd_down, 20));
    const enemies = (battle, unit) => kit.enemiesInGrid(battle, unit, null);

    return {
      skill: {
        kind: 'instant',
        trigger: { rule: 'SEARCH', rangeOnly: true, canHitFly: true },
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 10),
        onStart({ battle, unit }) {
          // [ASSUMED] His own cast never heals him, not even on enemies that still carry an earlier Cinder of his.
          unit.mem.jiaoqiuCasting = true;
          for (const target of enemies(battle, unit)) {
            battle.applyDot(target, {
              key: DOT,
              source: unit,
              type: 'arts',
              atkRatio: kit.num(bb?.dot_ratio, 0.5),
              ticks: duration,
            });
            for (const old of target.buffs.filter((b) => b.key === CINDER && b.source === unit))
              battle.removeBuff(target, old);
            // One instance per Jiaoqiu under one key: it is a single kind of debuff, but no copy ends another's.
            battle.addBuff(target, {
              key: CINDER,
              source: unit,
              duration,
              refresh: 'independent',
              maxStacks: 99,
              visible: true,
              tags: ['debuff', 'plugin:hsr-jiaoqiu'],
            });
          }
          unit.mem.jiaoqiuCasting = false;
        },
      },
      install(battle, unit) {
        battle.on(
          'debuffApplied',
          ({ source, target, buff }) => {
            // The passive is a standing aura, not an application.
            if (!fielded(unit) || buff?.key === SLOW) return;
            if (source?.side !== 'ally' || !['op', 'token'].includes(source.kind) || !fielded(source)) return;
            if (source === unit && unit.mem.jiaoqiuCasting) return;
            // The Cinder being applied does not count itself. Copies do not stack: the highest ATK pays.
            let best = null;
            for (const b of target.buffs)
              if (b.key === CINDER && b !== buff && fielded(b.source) && (!best || b.source.s.atk > best.s.atk))
                best = b.source;
            if (best === unit) battle.heal(unit, source, unit.s.atk * healScale);
          },
          { owner: unit },
        );

        const slowed = new Set();
        // A quarter second, not every tick: each callback spends the plugin's action budget.
        battle.every(
          0.25,
          () => {
            const now = fielded(unit)
              ? enemies(battle, unit).filter((e) => e.alive && e.buffs.some((b) => b.tags.includes('dot')))
              : [];
            for (const enemy of slowed) {
              if (now.includes(enemy)) continue;
              slowed.delete(enemy);
              const own = enemy.findBuff(SLOW);
              if (own?.source === unit) battle.removeBuff(enemy, own);
            }
            // One shared debuff for every copy: whoever comes first holds it, the next one takes over.
            for (const enemy of now) {
              if (enemy.findBuff(SLOW)) continue;
              battle.addBuff(enemy, { key: SLOW, source: unit, mods: { aspd }, spreadable: false, tags: ['debuff'] });
              slowed.add(enemy);
            }
          },
          { owner: unit },
        );
      },
    };
  });
}
