import { kit } from 'sp:sdk@1';

const CHAR = 'char_x_hsr_imbibitor_lunae_one';
const TOKEN = 'token_x_hsr_imbibitor_lunae_terrae';
const live = (unit) => unit?.alive && unit.deployed;

function installSupport(battle) {
  battle.on('battleStart', () => {
    for (const player of battle.players) {
      const owners = player.units.filter((u) => u.def.charId === CHAR);
      if (!owners.length) continue;
      battle.on('hsr:trainDeparture', (ev) => {
        if ((ev.ownerId ?? ev.source?.ownerId) !== player.playerId) return;
        for (const owner of owners) {
          if (!live(owner)) continue;
          // [ASSUMED] An extra cast neither consumes SP nor resets the regular cooldown.
          const skill = owner.skill,
            until = skill.cooldownUntil;
          skill.cooldownUntil = battle.time;
          try {
            skill.activate('train', { free: true });
          } finally {
            skill.cooldownUntil = until;
          }
        }
      });
    }
  });
}

export default function setup(sp) {
  sp.content.register({ install: installSupport });
  sp.kits.register(CHAR, (bb) => ({
    skill: {
      kind: 'instant',
      trigger: { rule: 'SP_FULL', extraEnemyInRange: true },
      endCooldown: bb.end_cooldown,
      onStart({ battle, unit }) {
        const amount = unit.s.atk * bb.atk_scale;
        battle.fx('beam', {
          x: unit.x,
          y: unit.y,
          tx: unit.x + 4 * unit.fwd[1],
          ty: unit.y + 4 * unit.fwd[0],
          id: unit.id,
        });
        for (const target of kit.enemiesInGrid(battle, unit, null)) {
          battle.dealDamage({
            source: unit,
            target,
            type: 'arts',
            amount,
            isSkill: true,
            tags: ['skill', 'imbibitor_deluge'],
          });
        }
      },
    },
    install(battle, unit) {
      const token = battle.allyUnits.find((u) => u.kind === 'token' && u.defId === TOKEN && u.ownerUnit === unit);
      if (!token) return;
      battle.on(
        'deploy',
        ({ unit: arrived }) => {
          if (arrived === token) token.profile.noAttack = true;
        },
        { owner: unit },
      );
      battle.on(
        'damageApplied',
        ({ source, target, hpRemoved }) => {
          if (target !== token || !(hpRemoved > 0) || source?.side !== 'enemy' || !live(source) || !live(unit)) return;
          battle.dealDamage({
            source: token,
            target: source,
            type: 'true',
            amount: unit.s.atk * 0.2,
            canDodge: false,
            tags: ['terrae_retaliation'],
          });
        },
        { owner: unit },
      );
      battle.on(
        'death',
        ({ unit: departed }) => {
          if (departed === unit && live(token)) battle.retreat(token, { permanent: true });
        },
        { owner: unit },
      );
    },
  }));
}
