import { kit } from 'sp:sdk@1';

const ELATION = 'bond_x_currency_protocol_elation';
const WAVE = [
  [0, 1],
  [0, 2],
  [0, 3],
];
const GROUND = { groundOnly: true, canHitFly: false };
const live = (u) => u.alive && u.deployed;
const member = (u, id) => (u.def?.bonds ?? u.def?.raw?.bonds)?.includes(id);

function push(battle, unit, target, tiles) {
  if (live(target))
    battle.displace(target, { x: unit.fwd[1], y: unit.fwd[0] }, tiles, { dur: 0.12 * tiles, keepFacing: true });
}

function installElation(battle) {
  battle.on('battleStart', () => {
    for (const player of battle.players) {
      if (!player.bonds[ELATION]?.active) continue;
      let timerStarted = false,
        until = 0;
      battle.on('hsr:ahaMoment', ({ ownerId, duration = 10 }) => {
        if (ownerId === player.playerId) until = battle.time + duration;
      });
      battle.on('damageCalculate', ({ source, dmg }) => {
        if (
          battle.time < until &&
          source?.ownerId === player.playerId &&
          member(source, ELATION) &&
          !dmg.tags.includes('elation')
        )
          dmg.tags = [...dmg.tags, 'elation'];
      });
      battle.on('damageApplied', ({ source, target }) => {
        if (timerStarted) return;
        if (
          (source?.ownerId === player.playerId && target.side === 'enemy') ||
          (target.ownerId === player.playerId && source?.side === 'enemy')
        ) {
          timerStarted = true;
          battle.every(30, () => {
            if (!player.bonds[ELATION]?.active) return;
            battle.emit('hsr:ahaMoment', { ownerId: player.playerId, duration: 10 });
          });
        }
      });
    }
  });
}

export default function setup(sp) {
  sp.content.register({ install: installElation });
  sp.kits.register('char_x_hsr_trailblazer_one', (bb) => ({
    trait: { atkScale: 0.5, splashRadius: 0.5, splashScale: 1 },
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
      function gain(event) {
        if (!own(event)) return;
        const bonds = battle.getPlayer(unit.ownerId).bonds;
        for (const id of unit.def.bonds ?? unit.def.raw.bonds) {
          const n = gains.get(id) ?? 0;
          if (!bonds[id]?.active || n >= 10) continue;
          const added = battle.addLayers(unit.ownerId, id, 1, 'plugin:hsr-trailblazer', { source: unit });
          if (added > 0) gains.set(id, n + 1);
        }
      }
      battle.on('hsr:trainDeparture', gain, { owner: unit });
      battle.on('hsr:ahaMoment', gain, { owner: unit });
      battle.on(
        'hsr:trainImpact',
        (event) => {
          const target = event.enemy ?? event.target;
          if (!own(event) || !kit.enemiesInGrid(battle, unit, null, GROUND).includes(target)) return;
          // [ASSUMED] Elation uses a tagged physical hit pending a damage formula.
          battle.dealDamage({
            source: unit,
            target,
            type: 'phys',
            amount: unit.s.atk * 0.5,
            tags: ['elation', 'trailblazer_impact'],
          });
          push(battle, unit, target, 1);
        },
        { owner: unit },
      );
    },
  }));
}
