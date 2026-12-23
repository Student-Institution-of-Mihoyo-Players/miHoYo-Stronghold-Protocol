// Currency roster only. The base plugin also defines the hotel and the garden.
import { pieceBonds } from './bondsMeta.js';
import { ERR, PHASE } from '../../shared/constants.js';
import { OK, fail } from './player/common.js';

const prefix = 'bond_x_currency_roster_test_';
export const moon = 'bond_x_currency_protocol_phantasmoon_games',
  travelers = 'bond_x_currency_protocol_stellar_travelers',
  commerce = prefix + 'ten_thousand_stars',
  hunters = prefix + 'stellaron_hunters',
  band = prefix + 'girls_band',
  hotel = 'bond_x_currency_protocol_grand_restaurant',
  garden = 'bond_x_currency_protocol_chimera_garden';
const item = 'item_x_currency_roster_test_';
export const mark = item + 'mark',
  invite = item + 'invite',
  bounty = item + 'bounty',
  special = item + 'elite_bounty';
// Provisional balance values for the test roster.
const specialChance = 0.2;
export const refreshChance = (layers) => Math.min(0.5, 0.1 + layers * 0.001);
export const active = (ps, id) => !!ps.bonds?.[id]?.active;
const tier = (ps, id) => ps.bonds?.[id]?.tier ?? 0;

function gift(ps, id) {
  return ps.acquireItem(id, { source: 'rosterBond', deferMerge: !!ps._deferItemMerge });
}
// A permanent milestone can be crossed while inactive. Catch up once on activation.
// Never read temporary layers from a battle snapshot or a deployed Dan Heng.
export function milestones(ps) {
  const state = (ps.rosterMilestones ??= { moon: 0, hotel: 0 });
  if (active(ps, moon)) {
    const earned = Math.floor((ps.layers[moon] ?? 0) / 10);
    const n = earned - state.moon;
    if (n > 0) {
      state.moon = earned;
      if (ps._deferItemMerge || [PHASE.COMBAT, PHASE.UNITE, PHASE.SETTLE].includes(ps.m.phase)) ps.pendingFunds += n;
      else ps.addFunds(n, { reason: 'phantomMoon' });
    }
  }
  if (active(ps, hotel)) {
    const earned = Math.floor((ps.layers[hotel] ?? 0) / 50);
    const n = earned - state.hotel;
    if (n > 0) {
      state.hotel = earned;
      for (let i = 0; i < n; i++) gift(ps, invite);
    }
  }
}
export function syncTravelerMark(ps) {
  if (
    tier(ps, travelers) < 2 ||
    !ps.gd.bond(band) ||
    ps.travelerMarkGranted ||
    !ps.alive ||
    ps.m.players?.get(ps.playerId) !== ps
  )
    return;
  ps.travelerMarkGranted = true;
  if (!gift(ps, mark)) ps.travelerMarkGranted = false;
}
export function onPromotion(ps) {
  if (active(ps, commerce)) {
    ps.shop.freeRefreshes++;
    ps.dirty();
  }
}
export function rosterBondEvent(ps, hook, ev) {
  switch (hook) {
    case 'onActiveBonds':
    case 'onLayers':
      milestones(ps);
      break;
    case 'onPrepStart':
      if (tier(ps, moon) >= 2) ps.addLayers(moon, ps.bonds[moon].count, { reason: 'phantomMoon' });
      if (active(ps, hunters)) {
        gift(ps, bounty);
        if (tier(ps, hunters) >= 2) gift(ps, ps.m.rngMeta.chance(specialChance) ? special : bounty);
      }
      break;
    case 'onPrepEnd':
      if (active(ps, travelers))
        for (const id of Object.keys(ps.bonds).filter((id) => active(ps, id)))
          ps.addLayers(id, 2, { requireActive: true, reason: 'stellarTravelers' });
      break;
    case 'onBuy':
      if (ev.kind === 'chess' && active(ps, garden) && ps.gd.chess(ev.slot.id)?.bonds?.includes(garden))
        ps.addLayers(garden, 2, { reason: 'gardenPurchase' });
      break;
    case 'onRefresh':
      if (active(ps, commerce) && ps.m.rngMeta.chance(refreshChance(ps.bonds[commerce].layers)))
        ps.shop.freeRefreshes++;
      break;
    case 'onMerge':
      if (ev.kind === 'chess') onPromotion(ps);
      break;
  }
}
export function useRosterItem(ps, loc, target) {
  const id = loc.piece.id;
  if (id !== invite && id !== bounty && id !== special) return null;
  if (id === invite) {
    const bonds = pieceBonds(ps.gd, target, ps.m.rules);
    const ids = [];
    for (let i = 0; i < 3; i++) {
      const pick = ps.m.pool.roll(ps.m.rngMeta, {
        maxTier: ps.shop.level,
        filter: (cid) => {
          const rec = ps.gd.chess(cid);
          return !ids.includes(cid) && rec?.bonds?.some((b) => bonds.includes(b)) && !ps.m.chessExcluded(rec);
        },
      });
      if (!pick) break;
      ids.push(pick);
    }
    if (!ids.length) return fail(ERR.BAD_TARGET, '当前本数没有可聘请的同羁绊角色');
    const offer = ps.pushRewardOffer('rosterInvite', { ids, label: '羁绊聘请书', tier: ps.shop.level });
    if (!offer) return fail(ERR.BAD_TARGET);
    for (const slot of offer.slots) slot.price = 0;
  } else {
    if ([ps.gd.bossRound, ps.gd.hiddenRound].includes(ps.m.round)) return fail(ERR.WRONG_PHASE);
    const cards = ps.gd.choices.cards.bounty.filter(
      (c) =>
        c.rounds === 1 &&
        ps.gd.enemy(c.enemyKey) &&
        (id === special ? c.draftPool === 'boss' && c.count === 1 && !c.name.includes('特训') : c.payout === 'perfect'),
    );
    if (cards.length < 3) return fail(ERR.BAD_TARGET);
    const result = ps.m.offerBountyChoice(ps, cards, id);
    if (!result.ok) return result;
    if (id === special) {
      // offerBountyChoice has already drawn the enemies. Only change this player's copies.
      const rewards = [
        ['equipment', '随机一阶装备'],
        ['atk', '全队本局攻击力 +5%'],
        ['hp', '全队本局生命值 +5%'],
      ];
      ps.personalChoice.cards = ps.personalChoice.cards.map((c, i) => {
        const [rosterReward, label] = rewards[i];
        return {
          ...c,
          effectId: 'rosterSpecial_' + c.enemyKey,
          name: '特殊悬赏 · ' + c.name,
          desc: '下场追加1名小首领，完美作战获得' + label + '。',
          coin: 0,
          payout: 'perfect',
          rosterReward,
        };
      });
    }
  }
  ps._detach(loc);
  ps.releaseItemStock(loc.piece);
  ps.stats.itemsEquipped++;
  ps.recompute();
  return OK;
}

export function paySpecialBounty(ps, reward) {
  if (reward === 'equipment') {
    const id = ps.m.rollItemId({ tier: 1 });
    if (id) ps.acquireItem(id, { source: 'specialBounty' });
  } else if (reward === 'atk' || reward === 'hp') {
    const bonus = (ps.rosterBountyBonus ??= { atk: 0, hp: 0 });
    bonus[reward] += 5;
    ps.dirty();
  }
}
export function rosterBattleInput(ps, input) {
  if (ps.rosterBountyBonus)
    for (const u of input.units)
      if (u.kind === 'chess')
        u.bountyBonus = { atk: ps.rosterBountyBonus.atk / 100, hp: ps.rosterBountyBonus.hp / 100 };
  if (tier(ps, band) === 2) {
    const floor = input.bonds[band].layers;
    for (const b of Object.values(input.bonds)) if (b.active) b.layers = Math.max(b.layers, floor);
  }
  if (tier(ps, commerce) >= 2) {
    const elites = input.units.filter((u) => u.kind === 'chess' && ps.gd.isGolden(u.chessId));
    for (const u of elites) {
      const p = ps.find(u.uid)?.piece;
      const member = p && pieceBonds(ps.gd, p, ps.m.rules).includes(commerce);
      u.commerceBonus = elites.length * 0.05 * (member ? 1.5 : 1);
    }
  }
}
