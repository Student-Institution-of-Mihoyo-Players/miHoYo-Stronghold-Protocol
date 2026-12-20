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
  if (hit.kind !== 'main' || !unit.skill.active) return;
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
      kind: 'duration',
      trigger: 'SEARCH',
      allyTargets: false,
      endCooldown: 10,
      onStart({ battle, unit }) {
        unit.skillAnimUntil = battle.time + 0.8;
      },
    },
  }));
}
