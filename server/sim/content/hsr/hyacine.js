import { strongestSourceBuff } from './strongestAura.js';

const ICA = 'token_x_hsr_hyacine_ica';

// Other max-HP effects preserve HP percentage. After Rain preserves absolute HP
// when its aura enters or leaves, including when another stat modifier is active.
function changeCap(ally, change) {
  const before = ally.s.maxHp;
  const hp = ally.hp;
  change();
  const after = ally.s.maxHp;
  if (before !== after) ally.hp = Math.min(hp, after);
}

const AFTER_RAIN = strongestSourceBuff('hyacine:afterRain', {
  mods: (v) => ({ hpMul: 1 + v }),
  sourceActive: (src) => !!src.skill?.active,
  wrap: changeCap,
});

export function hyacineKit(bb) {
  let ica = null;
  let rescueReady = true;
  const cooldown = new WeakMap();
  const affected = new Set();
  function syncAura(battle, unit, allies) {
    const eligible = new Set(allies);
    for (const ally of affected) {
      if (eligible.has(ally)) continue;
      affected.delete(ally);
      AFTER_RAIN.clear(battle, ally, unit);
    }
    for (const ally of eligible) {
      affected.add(ally);
      AFTER_RAIN.set(battle, ally, unit, bb.cap);
    }
  }
  return {
    install(battle, unit) {
      battle.on(
        'deploy',
        ({ unit: deployed }) => {
          if (deployed !== unit) return;
          if (ica?.alive) {
            ica.tileR = unit.tileR;
            ica.tileC = unit.tileC;
            ica.x = unit.x + 0.32;
            ica.y = unit.y - 0.22;
            return;
          }
          ica = battle.spawnToken(unit, ICA, unit.tileR, unit.tileC, {
            companion: true,
            untargetable: true,
            position: { x: unit.x + 0.32, y: unit.y - 0.22 },
            kit: {
              trait: { noAttack: true },
              install(b, token) {
                b.addBuff(token, {
                  key: 'hyacine:ica:companion',
                  // Attached companion cannot die independently: immune to damage, hostile statuses, and HP loss.
                  flags: {
                    invulnerable: true,
                    untargetable: true,
                    noHpLoss: true,
                    noBlock: true,
                    isolated: true,
                    noHeal: true,
                    healFree: true,
                  },
                  persist: true,
                  allowDead: true,
                });
              },
            },
          });
        },
        { owner: unit },
      );
      battle.on(
        'death',
        ({ unit: departed }) => {
          if (departed === unit) {
            syncAura(battle, unit, []);
            if (ica?.alive) battle.retreat(ica, { permanent: true, reason: 'expired' });
          } else if (affected.has(departed)) {
            affected.delete(departed);
            AFTER_RAIN.drop(battle, departed, unit);
          }
        },
        { owner: unit },
      );
      battle.on(
        'tick',
        () => {
          if (ica?.alive && unit.alive && unit.deployed) {
            ica.tileR = unit.tileR;
            ica.tileC = unit.tileC;
            ica.x = unit.x + 0.32;
            ica.y = unit.y - 0.22;
          }
          if (unit.alive && unit.deployed && unit.skill.active) {
            syncAura(
              battle,
              unit,
              battle.alliesInGrid(unit).filter((a) => a !== ica),
            );
          } else if (affected.size) {
            syncAura(battle, unit, []);
          }
        },
        { owner: unit },
      );
      battle.on(
        'fatal',
        (ev) => {
          if (
            !rescueReady ||
            ev.prevented ||
            !unit.alive ||
            !unit.deployed ||
            ev.unit.kind !== 'op' ||
            ev.kind !== 'damage'
          )
            return;
          const allies = battle.alliesInGrid(unit).filter((a) => a.kind === 'op');
          if (!allies.includes(ev.unit)) return;
          rescueReady = false;
          ev.prevented = true;
          ev.unit.hp = ev.before;
          for (const target of allies) battle.heal({ source: unit, target, amount: target.s.maxHp * 0.5 });
        },
        { owner: unit, priority: -5 },
      );
      battle.on(
        'damageApplied',
        ({ source, credit, target, hpRemoved }) => {
          if (
            !unit.skill.active ||
            !ica?.alive ||
            !unit.alive ||
            (source ?? credit)?.side !== 'enemy' ||
            target.side !== 'ally' ||
            target === ica ||
            target.hp <= 0 ||
            hpRemoved <= 0 ||
            !battle.alliesInGrid(unit).includes(target) ||
            (cooldown.get(target) ?? 0) > battle.time + 1e-9
          )
            return;
          cooldown.set(target, battle.time + 2);
          const healed = battle.heal({ source: ica, target, amount: unit.maxHp * bb.rescue });
          if (healed > 0 && unit.skill.active)
            battle.applyStrongest(target, 'hyacine:haste', {
              duration: 4,
              source: ica,
              value: bb.haste,
              mods: (v) => ({ aspd: v }),
            });
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'duration',
      heal: true,
      trigger: { rule: 'SEARCH' },
      onStart({ battle, unit }) {
        rescueReady = true;
        const allies = battle.alliesInGrid(unit).filter((a) => a !== ica);
        syncAura(battle, unit, allies);
        for (const target of allies) battle.heal({ source: unit, target, amount: unit.maxHp * bb.burst });
      },
      onEnd({ battle, unit }) {
        syncAura(battle, unit, []);
      },
    },
  };
}
