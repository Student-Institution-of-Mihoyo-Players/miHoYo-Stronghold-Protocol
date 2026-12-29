// Attach passive effects without replacing the plugins' declarative skill definitions.
export function withCardTalents(kit, def, bb) {
  if (def.charId === 'char_x_hsr_welt_caster') {
    kit.install = (battle, unit) => {
      battle.on(
        'hsr:trainImpact',
        ({ enemy, ownerId }) => {
          if (!unit.alive || !unit.deployed || ownerId !== unit.ownerId || !enemy?.alive) return;
          battle.addBuff(enemy, {
            key: 'welt:gravity',
            source: unit,
            refresh: 'replace',
            duration: 5,
            mods: { massFlat: -1, defPct: -0.1 },
          });
          battle.applyStrongest(enemy, 'slowdown', {
            source: unit,
            duration: 5,
            value: 0.3,
            mods: (v) => ({ moveMul: 1 - v, batPct: v / (1 - v) }),
          });
        },
        { owner: unit },
      );
    };
  }
  if (def.charId !== 'char_x_hsr_mydei_one') return kit;
  let saves = 3,
    remainder = 0,
    stacks = 0;
  const start = kit.skill.onStart;
  const ratio = bb.ratio;
  kit.skill.onStart = (ctx) => {
    const spent = stacks;
    stacks = 0;
    // Snapshot before the HP cost. Its own HP loss charges the next activation.
    bb.ratio = ratio * (1 + spent * 0.1);
    try {
      return start(ctx);
    } finally {
      bb.ratio = ratio;
    }
  };
  kit.install = (battle, unit) => {
    const accumulateHpChange = (delta) => {
      if (!unit.alive || !unit.deployed) return;
      remainder += Math.abs(delta);
      const n = Math.floor(remainder / 200);
      if (!n) return;
      remainder -= n * 200;
      stacks += n;
      unit.skill.gainSp(n, 'talent');
    };
    battle.on(
      'fatal',
      (ev) => {
        if (ev.unit !== unit || ev.prevented || !saves) return;
        saves--;
        ev.prevented = true;
        unit.hp = unit.s.maxHp * 0.5;
        // The damage pipeline only emits hpChanged for net HP loss after a fatal save.
        // Credit net gains here; net losses are still counted by the normal hook below.
        if (unit.hp > ev.before) accumulateHpChange(unit.hp - ev.before);
      },
      { owner: unit, priority: 10 },
    );
    battle.on(
      'hpChanged',
      ({ target, delta }) => {
        if (target === unit) accumulateHpChange(delta);
      },
      { owner: unit },
    );
  };
  return kit;
}
