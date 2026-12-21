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

function cast({ battle, unit, target }) {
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
      trigger: 'SINGLE_ENEMY',
      allyTargets: false,
      endCooldown: 2,
      onStart: cast,
    },
  }));
}
