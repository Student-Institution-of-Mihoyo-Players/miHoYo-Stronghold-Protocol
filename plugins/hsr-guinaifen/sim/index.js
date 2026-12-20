const plugin = 'plugin:hsr-guinaifen';
const firecracker = plugin + ':firecracker';
const tags = [plugin, 'dot', 'firecracker'];

function onEachHit(battle, unit, target, hit) {
  if (
    !target?.alive ||
    target.side !== 'enemy' ||
    !['main', 'splash'].includes(hit.kind) ||
    hit.isSkill ||
    !(hit.dealt > 0)
  )
    return;
  battle.addBuff(target, {
    key: plugin + ':def',
    source: unit,
    duration: 3,
    refresh: 'replace',
    visible: true,
    mods: { defMul: 0.8 },
  });
}

function cast({ battle, unit }) {
  const candidates = battle.enemiesInKeys(unit.rangeKeys, unit, unit.profile);
  for (const enemy of battle.blockedTargets(unit, unit.profile)) {
    if (!candidates.includes(enemy)) candidates.push(enemy);
  }
  // Match default targeting: blocked, taunt, shortest remaining route, then spawn order.
  candidates.sort(
    (a, b) =>
      Number(b.blockedBy === unit) - Number(a.blockedBy === unit) ||
      (b.s.taunt || 0) - (a.s.taunt || 0) ||
      battle.remainingDistance(a) - battle.remainingDistance(b) ||
      a.spawnSeq - b.spawnSeq,
  );
  const target = candidates[0];
  if (!target) return;
  unit.skillAnimUntil = battle.time + 0.8;
  // [ASSUMED] The single direct hit uses her basic physical damage type.
  battle.dealDamage({ source: unit, target, type: 'phys', amount: unit.s.atk, isSkill: true, tags: ['skill', plugin] });
  if (!target.alive) return;
  battle.applyDot(target, {
    key: firecracker + ':' + unit.ownerId,
    source: unit,
    type: 'arts',
    atkRatio: 1,
    ticks: 2,
    tags,
  });
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_guinaifen_one', () => ({
    trait: { splashRadius: 1, splashScale: 0.5, onEachHit },
    skill: {
      kind: 'charges',
      trigger: 'SEARCH',
      allyTargets: false,
      endCooldown: 2,
      onStart: cast,
    },
  }));
}
