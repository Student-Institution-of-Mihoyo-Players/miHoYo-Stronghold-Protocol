import { kit } from 'sp:sdk@1';

// The skill range of the archive. The Talent uses it too.
const WAVE = [
  [0, 0],
  [0, 1],
  [0, 2],
  [0, 3],
];
const GROUND = { groundOnly: true, canHitFly: false };
const live = (u) => u.alive && u.deployed;

function push(battle, unit, target, tiles) {
  if (live(target))
    battle.displace(target, { x: unit.fwd[1], y: unit.fwd[0] }, tiles, { dur: 0.12 * tiles, keepFacing: true });
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_trailblazer_one', (bb) => ({
    skill: {
      kind: 'instant',
      trigger: 'SP_FULL',
      endCooldown: bb.end_cooldown,
      onStart({ battle, unit }) {
        battle.fx('beam', {
          x: unit.x,
          y: unit.y,
          tx: unit.x + 3 * unit.fwd[1],
          ty: unit.y + 3 * unit.fwd[0],
          id: unit.id,
        });
        for (const target of kit.enemiesInGrid(battle, unit, WAVE, GROUND)) {
          battle.dealDamage({
            source: unit,
            target,
            type: 'phys',
            amount: unit.s.atk * bb.atk_scale,
            isSkill: true,
            tags: ['skill', 'trailblazer_wave'],
          });
          push(battle, unit, target, 3);
        }
      },
    },
    install(battle, unit) {
      const own = (event) => live(unit) && (event.ownerId ?? event.source?.ownerId) === unit.ownerId;
      const gains = new Map();
      const amount = unit.def.golden ? 2 : 1;
      function gain(event) {
        if (!own(event)) return;
        const bonds = battle.getPlayer(unit.ownerId).bonds;
        for (const id of unit.def.bonds ?? unit.def.raw.bonds) {
          const n = gains.get(id) ?? 0;
          if (!bonds[id]?.active || n >= 10 * amount) continue;
          const added = battle.addLayers(unit.ownerId, id, amount, 'plugin:hsr-trailblazer', { source: unit });
          if (added > 0) gains.set(id, n + amount);
        }
      }
      battle.on('hsr:trainDeparture', gain, { owner: unit });
      battle.on('hsr:ahaMoment', gain, { owner: unit });
      // Tagged damage: the shared Elation formula reads 50% ATK as 50% of the Elation base.
      function cheer() {
        for (const target of kit.enemiesInGrid(battle, unit, WAVE, GROUND)) {
          battle.dealDamage({
            source: unit,
            target,
            type: 'phys',
            amount: unit.s.atk * 0.5,
            tags: ['elation', 'trailblazer_impact'],
          });
          push(battle, unit, target, 1);
        }
      }
      let departures = 0;
      let answered = -1; // the departure whose impact the Talent has already answered
      battle.on('hsr:trainDeparture', (event) => own(event) && departures++, { owner: unit });
      battle.on('hsr:ahaMoment', (event) => own(event) && cheer(), { owner: unit });
      battle.on(
        'hsr:trainImpact',
        (event) => {
          if (answered === departures || !own(event)) return;
          answered = departures;
          cheer();
        },
        { owner: unit },
      );
    },
  }));
}
