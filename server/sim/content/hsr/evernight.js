import { bodyOnTile } from '../../body.js';

export function evernightKit() {
  return {
    install(battle, unit) {
      const owner = { owner: unit };
      function connect({ unit: token }) {
        if (token.ownerUnit !== unit || token.defId !== 'token_x_hsr_evernight_test_jellyfish_cluster') return;
        unit.mem.longNight = token;
        token.profile.noAttack = true;
      }
      battle.on('deploy', connect, owner);
      battle.on(
        'battleReady',
        () => {
          for (const token of battle.allyUnits) connect({ unit: token });
        },
        owner,
      );
      battle.on(
        'death',
        ({ unit: token }) => {
          if (token !== unit.mem.longNight || token.removed) return;
          const used = Math.min(token.mem.savedTime ?? 0, Math.max(0, token.mem.respawnAt - battle.time));
          token.mem.respawnAt -= used;
          token.mem.savedTime = (token.mem.savedTime ?? 0) - used;
        },
        { owner: unit, priority: -20 },
      );
      battle.on(
        'tick',
        () => {
          const token = unit.mem.longNight;
          if (!token?.alive || !token.deployed) return;
          const targets = battle.enemies.filter(
            (e) => e.alive && e.deployed && !e.hidden && !e.isFlying && bodyOnTile(e, token.tileR, token.tileC),
          );
          if (!targets.length) return;
          const amount = token.s.maxHp;
          battle.dealHPLose({ source: token, target: token, amount });
          for (const target of targets)
            if (target.alive)
              battle.dealDamage({ source: token, target, amount, type: 'arts', tags: ['summon', 'longNight'] });
        },
        owner,
      );
    },
    skill: {
      kind: 'instant',
      trigger: 'SP_FULL',
      endCooldown: 4,
      onStart({ battle, unit }) {
        const token = unit.mem.longNight;
        if (!token) return;
        const used = token.alive ? 0 : Math.min(10, Math.max(0, token.mem.respawnAt - battle.time));
        if (used) token.mem.respawnAt -= used;
        token.mem.savedTime = (token.mem.savedTime ?? 0) + 10 - used;
      },
    },
  };
}
