import { kit } from 'sp:sdk@1';

const LITTLE_GIANTS = 'bond_x_currency_protocol_little_giants';
const SPEED_KEY = 'plugin:hsr-sparkle:giant-speed';
const AREA = [
  [0, 0],
  [0, 1],
  [0, 2],
  [0, 3],
  [-1, 1],
  [1, 1],
];
const live = (u) => u.alive && u.deployed && !u.hidden;
const isGiant = (u) => !!(u.def?.bonds ?? u.def?.raw?.bonds)?.includes(LITTLE_GIANTS);

/** Characters standing where the owner's active Little Giants bond reaches: four tiles, eight at tier two. */
function giantTargets(battle, unit) {
  const bond = battle.getPlayer(unit.ownerId)?.bonds?.[LITTLE_GIANTS];
  if (!bond?.active) return new Set();
  const team = battle.allyUnits.filter((u) => u.kind === 'op' && u.ownerId === unit.ownerId && live(u));
  const giants = team.filter(isGiant);
  const near = (a, b) => {
    const dr = Math.abs(a.tileR - b.tileR);
    const dc = Math.abs(a.tileC - b.tileC);
    return bond.tier >= 2 ? Math.max(dr, dc) === 1 : dr + dc === 1;
  };
  return new Set(team.filter((u) => giants.some((g) => near(u, g))));
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_sparkle_one', (bb) => {
    const speed = kit.num(bb?.giant_aspd, 10);
    const defDown = kit.num(bb?.def_down, 0.2);
    const fearChance = kit.num(bb?.fear_chance, 0.1);
    const fearDuration = kit.num(bb?.fear_duration, 1);

    function syncSpeed(battle, unit) {
      const held = unit.mem.sparkleSpeed;
      const next = live(unit) ? giantTargets(battle, unit) : new Set();
      for (const u of held)
        if (!next.has(u)) {
          const buff = u.findBuff(SPEED_KEY);
          if (buff?.source === unit) battle.removeBuff(u, buff);
        }
      for (const u of next)
        if (!u.findBuff(SPEED_KEY))
          battle.addBuff(u, { key: SPEED_KEY, source: unit, visible: true, mods: { aspd: speed } });
      unit.mem.sparkleSpeed = next;
    }

    return {
      skill: {
        kind: 'duration',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 8),
        mods: { atkPct: kit.num(bb?.atk, 0.5) },
        targeting: { rangeGrid: AREA },
        attack: { noAttack: true },
        onStart({ unit }) {
          unit.mem.sparkleClock = { pulse: 0, half: 0 };
        },
        onTick({ battle, unit, dt }) {
          const clock = unit.mem.sparkleClock;
          clock.pulse -= dt;
          if (clock.pulse > 1e-9) return;
          clock.pulse += 0.5;
          const roll = clock.half++ % 2 === 1; // the fear roll comes once a second
          for (const enemy of kit.enemiesInGrid(battle, unit, AREA)) {
            battle.applyStatus(enemy, 'defDown', { source: unit, value: defDown, duration: 0.6 });
            if (roll && battle.rng.chance(fearChance))
              battle.applyStatus(enemy, 'fear', { source: unit, duration: fearDuration });
          }
        },
      },
      install(battle, unit) {
        unit.mem.sparkleSpeed = new Set();
        battle.on('battleStart', () => syncSpeed(battle, unit), { owner: unit });
        battle.on('deploy', ({ unit: u }) => u.side === 'ally' && syncSpeed(battle, unit), { owner: unit });
        battle.on('death', ({ unit: u }) => u.side === 'ally' && syncSpeed(battle, unit), { owner: unit });
        // Covers moves without a redeployment.
        battle.every(1, () => syncSpeed(battle, unit), { owner: unit });
      },
    };
  });
}
