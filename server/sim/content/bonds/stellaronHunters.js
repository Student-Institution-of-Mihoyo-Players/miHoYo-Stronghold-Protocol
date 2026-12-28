import { HUNTERS, BOUNTY, SPECIAL_BOUNTY, HUNT_REWARDS } from '../../../../shared/stellaronHunters.js';
import { bondRecord, itemRecord } from '../support/index.js';

// [ASSUMED] Only the extra ticket can upgrade. See the module README for provisional balance.
const SPECIAL_CHANCE = 0.2;
const [EQUIPMENT, ATTACK] = HUNT_REWARDS;

function candidates(ctx, special) {
  const targets = new Map();
  for (const card of ctx.data.choices.cards.bounty) {
    if (!card.draft || card.payout !== 'kill' || card.rounds !== 1 || card.count !== 1 || !(card.coin > 0)) continue;
    const enemy = ctx.gd.enemy(card.enemyKey);
    if (!enemy || ctx.gd.inactiveEnemies?.has(card.enemyKey) || (enemy.rank === 'BOSS') !== special) continue;
    if (!targets.has(card.enemyKey)) targets.set(card.enemyKey, card);
  }
  const pool = [...targets.values()];
  if (!special) return pool;
  // [ASSUMED] Use the three lowest-tier available bounty bosses, one per disclosed reward.
  return pool
    .sort((a, b) => a.tier - b.tier)
    .slice(0, HUNT_REWARDS.length)
    .map((card, i) => {
      const effectId = HUNT_REWARDS[i];
      return {
        effectId,
        enemyKey: card.enemyKey,
        name: ctx.gd.enemy(card.enemyKey).name,
        desc: ctx.gd.effect(effectId).desc,
        tier: card.tier,
        coin: 0,
        payout: 'kill',
        rounds: 1,
        count: 1,
      };
    });
}

function onEquip(ctx, ev) {
  const cards = candidates(ctx, ev.item.id === SPECIAL_BOUNTY);
  if (cards.length < 3) {
    ev.error = 'BAD_TARGET';
    return;
  }
  const result = ctx.offerBountyChoice(cards, ev.item.id);
  if (!result.ok) {
    ev.error = result.error;
    ev.detail = result.detail;
  }
}

function onPrepStart(ctx) {
  if (!ctx.bondActive(HUNTERS)) return;
  ctx.grantItem(BOUNTY);
  if (ctx.bondCount(HUNTERS) >= 3) ctx.grantItem(ctx.rng.chance(SPECIAL_CHANCE) ? SPECIAL_BOUNTY : BOUNTY);
}

function onBattleResult(ctx, { result, unite }) {
  // [ASSUMED] A helper completing the contract still earns the reward for the ticket owner.
  if (!result?.hunterBounties && !unite?.hunterBounties) return;
  const claims = [result, unite].flatMap((field) => (field?.synthetic ? [] : (field?.hunterBounties ?? [])));
  const paid = new Set();
  for (const { id, owner, reward } of claims) {
    if (owner !== ctx.playerId || paid.has(id) || !HUNT_REWARDS.includes(reward)) continue;
    paid.add(id);
    if (reward === EQUIPMENT) {
      // [ASSUMED] If the entire tier is exhausted, give the attack bonus instead.
      const item = ctx.rollItem({ tier: 2 });
      if (item && ctx.grantItem(item)) continue;
    }
    const buff = ctx.gd.effect((reward === EQUIPMENT ? ATTACK : reward) + '_buff');
    ctx.addEffect({
      id: 'choice:' + buff.effectId + '#' + id,
      key: 'choice:' + buff.effectId,
      name: buff.name,
      desc: buff.desc,
      iconId: buff.effectId,
    });
  }
}

export function registerMeta(registry) {
  if (!bondRecord(HUNTERS) || !itemRecord(BOUNTY) || !itemRecord(SPECIAL_BOUNTY)) return;
  registry.bond(HUNTERS, { onPrepStart, onBattleResult });
  registry.item(BOUNTY, { onEquip });
  registry.item(SPECIAL_BOUNTY, { onEquip });
}

export function install(battle) {
  // Only the scheduled body can complete a bounty. Re-entry keeps its original id in mods.
  const targets = new Map();
  for (const spawn of battle.opts?.spawns ?? []) {
    if (!spawn?.mods) continue;
    const { bountyId, hunterReward } = spawn.mods;
    if (bountyId && hunterReward && spawn.tag === 'bounty') targets.set(bountyId, spawn);
  }
  if (!targets.size) return;
  const claims = [];
  battle.on('death', ({ unit, reason }) => {
    if (reason !== 'killed' || !unit.inTotal) return;
    const id = unit.mods?.bountyId;
    const spawn = targets.get(id);
    if (!spawn || unit.defId !== spawn.enemyKey) return;
    targets.delete(id);
    claims.push({ id, owner: spawn.sourcePlayerId ?? spawn.ownerPlayerId, reward: spawn.mods.hunterReward });
  });
  battle.on('battleEnd', ({ result }) => {
    for (const claim of claims) {
      // The original leaker has no per-player entry on the helpers' field.
      const report = battle.kind === 'unite' ? result : result.perPlayer[claim.owner];
      if (report) (report.hunterBounties ??= []).push(claim);
    }
  });
}
