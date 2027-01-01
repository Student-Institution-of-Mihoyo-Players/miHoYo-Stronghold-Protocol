// Shared across Cerydras. An activation ID also covers synchronous instant skillEnd events,
// while the weak key lets replaced skills disappear without retaining a battle.
const recasts = new WeakMap();
const ring = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];
const adjacent = (battle, unit) =>
  battle.unitsInGrid(unit, ring, { side: 'ally' }).filter((a) => a.kind === 'op' && a !== unit);
function grant(ally) {
  ally.mem.merit = (ally.mem.merit ?? 0) + 1;
}
export default function setup(sp) {
  sp.kits.register('char_x_hsr_cerydra_one', () => ({
    install(battle, unit) {
      battle.on(
        'skillEnd',
        ({ unit: ally, skill, reason }) => {
          if (
            recasts.get(skill) === skill.activations ||
            !unit.alive ||
            !unit.deployed ||
            reason === 'death' ||
            reason === 'withdrawn' ||
            !adjacent(battle, unit).includes(ally)
          )
            return;
          if (!(ally.mem.merit >= 6)) {
            grant(ally);
            return;
          }
          ally.mem.merit -= 6;
          const deployment = ally.deploySeq;
          const activation = skill.activations;
          // Complete the old cast and its end event before emitting a free skillStart.
          battle.after(0, () => {
            if (ally.deploySeq !== deployment || ally.skill !== skill || skill.activations !== activation) {
              ally.mem.merit += 6;
              return;
            }
            recasts.set(skill, activation + 1);
            if (!skill.activate('plugin:hsr-cerydra', { extra: true, preserveCooldown: true })) {
              recasts.delete(skill);
              ally.mem.merit += 6;
            }
          });
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'duration',
      trigger: 'SP_FULL',
      endCooldown: 4,
      onStart({ battle, unit }) {
        unit.mem.command = [];
        for (const ally of adjacent(battle, unit)) {
          grant(ally);
          const buff = battle.addBuff(ally, {
            key: 'plugin:hsr-cerydra:' + unit.id,
            source: unit,
            visible: true,
            mods: { atkPct: 0.1 },
          });
          if (buff) unit.mem.command.push([ally, buff]);
        }
      },
      onEnd({ battle, unit }) {
        for (const [ally, buff] of unit.mem.command ?? []) battle.removeBuff(ally, buff);
        unit.mem.command = [];
      },
    },
  }));
}
