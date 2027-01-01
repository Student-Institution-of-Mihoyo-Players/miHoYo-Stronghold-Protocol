// server/match/player/round.js — PlayerState methods: the round lifecycle the match calls — startRound (income, pending
// coins, the shop, summon stacks topped up), endPrep, eliminate (every copy back to the pool), recompute (legality,
// out-of-range summons, temp pieces into free hand slots, bonds; onActiveBonds when the set of active bonds changed),
// the bond views — and battleInput (the player's PlayerBattleInput: board units with their loadout, their 补位 mark or
// carried 联防 state, the reached layers).
// Installed on PlayerState.prototype by server/match/PlayerState.js (a method container: never instantiated; `this` is
// the player state).

import { startMiracleLog, prepareElation, elationInput } from '../elation.js';
import { deploymentBonds } from '../../../shared/pluginDeployment.js';
import { layerGainRoom } from '../../../shared/constants.js';
import { copyLayerBook, noteBattleLayers } from '../../../shared/layerSources.js';
import { boardOrder, pieceDir } from '../board.js';
import { equippedItemProgress } from '../itemProgress.js';
import { syncCommand, commandBattleInput, keepsFunds } from '../bandCommands.js';
import { computeBonds, bondSnapshot, activatedLayers, bondsWithGains } from '../bondsMeta.js';
import { gardenBattleInput, syncGardens } from '../beastGarden.js';
import {
  SPACE_ANCHOR_DEFAULT,
  TRAILBLAZE_SILVER_RAIL_BOND,
  spaceAnchorLane,
} from '../../../shared/trailblazeSilverRail.js';

import { FLEET, capacity } from '../../../shared/starskiff.js';

export class PlayerRound {
  startRound(r) {
    if (this.m.test) {
      const history = (this.trialHistory ??= []);
      history.push({ round: r, layers: 0, combat: 0, refreshes: 0, income: 0 });
      if (history.length > 100) history.shift();
    }
    startMiracleLog(this);
    this.round = { refreshes: 0, buys: 0, sells: 0, spent: 0, gainedChess: 0, arts: 0 };
    this.pendingLayerGains = null; // settled (or lapsed) at the last SETTLE
    this.pendingLayerSources = null;
    if (r > 1) this.shop.upgradePrice = Math.max(0, this.shop.upgradePrice - 1);
    // onIncome handlers may rewrite ev.income / ev.pending (e.g. 老鲤 withholds R1–R2 income until R3)
    const ev = { round: r, income: this.gd.income(r), pending: this.pendingFunds };
    this.pendingFunds = 0;
    this.m.dispatch(this, 'onIncome', ev);
    const nonNeg = (v) => (Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0);
    this.addFunds(nonNeg(ev.income) + nonNeg(ev.pending), { reason: 'income' });
    // temp is NOT wiped here: the last prep's deadline resolved what the player could act on (endPrep); what overflowed
    // after it (battle-result grants, SETTLE merges, returned equipment) is shown and usable in this prep (tempDue).
    // Queued reward offers (a promotion's pick, a strategy's special refresh, an item offer) are kept until picked —
    // they do not lapse at the prep deadline (PRTS 卫戍协议/帮助: the temporary shop leaves its state when one is bought;
    // community report relayed by the maintainer on 2026-10-15) — so an offer left with 稍后 is shown again in this prep
    this.ready = false;
    // summon stacks removed from temp at the last prep deadline come back (PRTS 卫戍协议/帮助 §手牌区); full hand ⇒ temp
    for (const p of [...this.board.values()]) if (p.kind === 'chess') this.grantTokensFor(p);
    this.rollShop({ keepFrozen: true });
    this.shop.frozen = false;
    for (const s of this.shop.slots) if (s) s.frozen = false;
    this.recompute();
  }

  /**
   * Prep deadline (Match.endPrep, after the <休整期结束时> onPrepEnd effects): the temp pieces due at this prep are
   * resolved; what overflowed after Ready or during onPrepEnd stays for the next prep, which `prepsEnded` now names.
   */
  endPrep() {
    this.resolveTemp();
    this.prepsEnded++;
    for (const uid of [...this._tempDue.keys()])
      if (!this.temp.some((p) => p && p.uid === uid)) this._tempDue.delete(uid);
    // (queued reward offers stay: they last until picked, startRound)
    prepareElation(this);
    this.clearUnfrozenShop();
    if (!keepsFunds(this)) this.funds = 0;
    this.ready = true;
    this.dirty();
  }

  // `effects` are kept: a 信标 gift still pending is delivered to the teammate at the next round start (builtin_gift is
  // flagged afterElimination — GitHub #86); nothing else of an eliminated player is dispatched.
  eliminate(round) {
    this.alive = false;
    this.ready = false;
    this.eliminatedRound = round;
    const all = [];
    for (const p of this.board.values()) all.push(p);
    for (const p of this.hand) if (p) all.push(p);
    for (const p of this.temp) if (p) all.push(p);
    for (const p of all) {
      this.returnCopies(p);
      if (p.kind === 'item') this.releaseItemStock(p);
      for (const it of p.items || []) this.releaseItemStock(it);
    }
    for (const it of this.starskiff?.items ?? []) this.releaseItemStock(it);
    this.starskiff = null;
    this.board.clear();
    this.hand.fill(null);
    this.temp.fill(null);
    this._tempDue.clear();
    this.offers = [];
    this.bounties = [];
    this.personalChoice = null;
    this.shop.slots = [];
    this.funds = 0;
    this.pendingFunds = 0;
    this.recompute();
  }

  recompute() {
    this.deployMap(); // a change of the deploy field (a boss round's prep) marks the legality stale
    if (this._legalityStale) this._evictIllegal();
    this._liftOutOfRange();
    // a free regular hand slot pulls a temp piece in (PRTS 卫戍协议/帮助 §手牌区 "常规手牌区出现空位时自动移入")
    this._fillHandFromTemp();
    // Swaps, forced withdrawals and ordinary bench moves all end a deployment.
    for (const piece of [...this.hand, ...this.temp]) if (piece?.deployBond) delete piece.deployBond;
    // A reverse bench swap or automatic placement bypasses the facing wheel.
    for (const p of this.board.values()) {
      if (p.kind !== 'chess') continue;
      const offer = deploymentBonds(
        this.gd.chess(p.id),
        (id) => this.gd.garrison(id),
        (id) => this.gd.bond(id),
      );
      if (offer && !offer.choices.includes(p.deployBond)) p.deployBond = offer.choices[0];
      else if (!offer && p.deployBond) delete p.deployBond;
    }
    // the states the last recompute stored: the change since then is reported once (_reportActiveBonds)
    const before = this.bonds;
    this.bonds = computeBonds(this.gd, this);
    const rail = this.bonds[TRAILBLAZE_SILVER_RAIL_BOND];
    // Only distinct board members supply vehicles. A virtual count bonus cannot supply an anchor.
    const railBonus = this.bondCountBonus[TRAILBLAZE_SILVER_RAIL_BOND] ?? 0;
    if (rail?.active && rail.count - railBonus >= 3) this.spaceAnchor ||= { ...SPACE_ANCHOR_DEFAULT };
    else this.spaceAnchor = null;
    const cap = capacity(this.bonds[FLEET]);
    if (cap && !this.starskiff) this.starskiff = this.newPiece('starskiff', FLEET, { items: [] });
    if (this.starskiff) {
      this.starskiff.cap = cap;
      const policy = this._slotPolicy();
      let used = 0;
      this.starskiff.items = this.starskiff.items.filter((it) => {
        if (cap && (!policy.occupies(it) || ++used <= policy.slotCap(cap))) return true;
        this.stow(it, { allowTemp: true });
        return false;
      });
      if (!cap) this.starskiff = null;
    }
    syncGardens(this);
    syncCommand(this);
    this.dirty();
    this._reportActiveBonds(before, this.bonds);
  }

  /**
   * onActiveBonds (docs/META.md §2.2): the set of active bonds differs between `before` and `after` — every path that
   * changes what the bonds count ends in recompute (a board edit in prep: place, move, swap, withdraw; buys, sells,
   * merges, transformations, temp moves, equipment, effects, an eviction). Bonds that light up pay their owed layer
   * milestones at once (维多利亚's hammers, 远见 / 奇迹's funds — the maintainer's report of 2026-10-15). Each recompute
   * reports the difference to the previous computed state, so a handler's own recompute (a hammer's onGain) reports
   * only what changed after it, and nothing twice. Never for an eliminated player (eliminate clears the board) nor a
   * detached copy (preview.js previewPlayer).
   */
  _reportActiveBonds(before, after) {
    if (!this.alive || typeof this.m.dispatch !== 'function') return;
    if (this.m.players && this.m.players.get(this.playerId) !== this) return;
    const activated = [];
    const deactivated = [];
    for (const id of this.gd.bondIds) {
      const was = !!(before && before[id] && before[id].active);
      const is = !!(after && after[id] && after[id].active);
      if (is && !was) activated.push(id);
      else if (was && !is) deactivated.push(id);
    }
    if (activated.length || deactivated.length) this.m.dispatch(this, 'onActiveBonds', { activated, deactivated });
  }

  activatedLayers() {
    return activatedLayers(this.bonds);
  }

  /**
   * The bond states the views show (m.private bonds, m.public players[].bonds): the computed states plus the pending
   * in-battle gains of this round's finished normal battle (bondsMeta.bondsWithGains). The 联防 field fights with them too
   * (battleInput `reached`); no other rule reads them.
   */
  bondsView() {
    return bondsWithGains(this.bonds, this.pendingLayerGains);
  }

  /** Where the layers of bondsView() came from: the book plus the same pending gains (m.private `layerSources`). */
  layerSourcesView() {
    const book = copyLayerBook(this.layerSources);
    for (const [bondId, n] of Object.entries(this.pendingLayerGains || {})) {
      const add = this.gd.bond(bondId) ? layerGainRoom(this.layers[bondId] || 0, Math.floor(Number(n) || 0)) : 0;
      noteBattleLayers(book, bondId, add, this.pendingLayerSources?.[bondId]);
    }
    return book;
  }

  /**
   * `reached`: the bonds carry the layers this round's own combat reached (bondsView: the pending in-battle gains, capped
   * like settle()) — the 联防 field (unite.js; PRTS 卫戍协议/帮助 §联防阶段 "将以其阵地当前的状态", [ASSUMED] the current
   * state includes those layers, as the strip shows them). The gains stay pending: settle() adds them once.
   */
  battleInput({ side = 'L', colOffset = 0, carry = null, reached = false } = {}) {
    // a terrain change not yet followed by a recompute (a content hook at the prep end) never fields an illegal board
    this.deployMap();
    if (this._legalityStale) this.recompute();
    const units = [];
    for (const { r, c, piece } of boardOrder(this.board)) {
      if (piece.kind === 'chess') {
        const u = {
          uid: piece.uid,
          kind: 'chess',
          chessId: piece.id,
          row: r,
          col: c,
          dir: pieceDir(piece),
          items: (piece.items || []).map((i) => i.id),
        };
        if (piece.meta?.coreflame) u.coreflame = { ...piece.meta.coreflame };
        if (piece.deployBond) u.deployBond = piece.deployBond;
        const progress = equippedItemProgress(this, piece);
        if (progress) u.itemProgress = progress;
        if (this.fieldsStandIn(piece.id)) {
          // 0.2.0 补位: a chess this player does not own fights as its stand-in (sim getChess(id, { standIn: true }): the
          // backup skill / module — no loadout fields, docs/SIM.md §12)
          u.standIn = true;
        } else {
          // DESIGN §16: the equipped skill / module (elite only) from the loadout (defaults when absent)
          const lo = this.loadoutFor(this.gd.chess(piece.id));
          u.skillIndex = lo.skillIndex;
          u.moduleId = lo.moduleId;
        }
        // 0.2.2: the potential / 练度 of an operator the player owns (the chess as itself — the player's 干员调配 settings,
        // 潜能 6 / 精英2 Lv.60 by default and for bots; never a stand-in's)
        const cv = u.standIn ? null : this.cultivationFor(this.gd.chess(piece.id));
        if (cv) {
          u.potential = cv.potential;
          u.cultivate = cv.cultivate;
        }
        // 皮肤 (docs/SKINS.md): the appearance this player wears for the operator the piece fields, carried into the sim
        // so it reaches Unit.skin and the snapshot every client draws from.
        const skinId = this.skinFor(this.gd.chess(piece.id));
        if (skinId) u.skin = skinId;
        if (carry && carry.has(piece.uid)) u.carryState = carry.get(piece.uid);
        units.push(u);
      } else if (piece.kind === 'token') {
        const u = {
          uid: piece.uid,
          kind: 'token',
          tokenId: piece.id,
          row: r,
          col: c,
          dir: pieceDir(piece),
          ownerUid: piece.ownerUid,
        };
        if (carry && carry.has(piece.uid)) u.carryState = carry.get(piece.uid); // 联防: { sp } (unite.js)
        units.push(u);
      }
    }
    const bandProgress = this.bandProgressView();
    const chimeras = gardenBattleInput(this);
    const input = {
      playerId: this.playerId,
      seat: this.seat,
      side,
      colOffset,
      units,
      ...(spaceAnchorLane(this.spaceAnchor) && this.bonds[TRAILBLAZE_SILVER_RAIL_BOND]?.active
        ? { spaceAnchors: [{ ...this.spaceAnchor }] }
        : {}),
      ...(this.starskiff ? { starskiff: { items: this.starskiff.items.map((it) => it.id) } } : {}),
      ...elationInput(this, units),
      ...commandBattleInput(this, units),
      ...(this.quintetCasts ? { quintetCasts: this.quintetCasts } : {}),
      bonds: bondSnapshot(reached ? this.bondsView() : this.bonds),
      ...(chimeras.length ? { chimeras } : {}),
      bandId: this.bandId,
      ...(bandProgress ? { bandProgress } : {}),
      playerEffects: this.effects
        .filter((e) => e.battle !== false)
        .map((e) => ({
          id: e.id,
          key: e.key ?? null,
          source: e.iconKind ?? null,
          params: e.params ?? null,
          counter: e.counter ?? null,
          data: e.data ?? null,
        })),
      deviceOverrides: { ...this.deviceOverrides },
    };
    // 规程 bench summons. Default tables have neither effect key, so the field is absent and the input stays as before.
    const bench = regulationBench(this);
    if (bench) input.bench = bench;
    return input;
  }
}

const SWITCH_EFFECTS = new Set([
  'act3autochess_gar_effect_switchcharinhand[trigger]',
  'act3autochess_gar_effect_switchhand_triggergar',
]);

function boardNeedsBench(ps) {
  for (const { piece } of boardOrder(ps.board)) {
    if (!piece || piece.kind !== 'chess') continue;
    const rec = ps.gd.chess(piece.id);
    const gids = rec && rec.garrisonIds;
    if (!Array.isArray(gids)) continue;
    for (const gid of gids) {
      const g = ps.gd.garrison(gid);
      if (g && SWITCH_EFFECTS.has(g.effectKey)) return true;
    }
  }
  return false;
}

/** Hand chess the switch garrisons may summon. Same loadout fields as a board unit. Rightmost is the highest index. */
function regulationBench(ps) {
  if (!boardNeedsBench(ps)) return null;
  const bench = [];
  for (let i = 0; i < ps.hand.length; i++) {
    const piece = ps.hand[i];
    if (!piece || piece.kind !== 'chess') continue;
    const rec = ps.gd.chess(piece.id);
    const u = {
      uid: piece.uid,
      kind: 'chess',
      chessId: piece.id,
      idx: i,
      dir: pieceDir(piece),
      items: (piece.items || []).map((it) => it.id),
      bonds: Array.isArray(rec && rec.bonds) ? rec.bonds.slice() : [],
    };
    const progress = equippedItemProgress(ps, piece);
    if (progress) u.itemProgress = progress;
    if (ps.fieldsStandIn(piece.id)) {
      u.standIn = true;
    } else {
      const lo = ps.loadoutFor(rec);
      u.skillIndex = lo.skillIndex;
      u.moduleId = lo.moduleId;
    }
    const cv = u.standIn ? null : ps.cultivationFor(rec);
    if (cv) {
      u.potential = cv.potential;
      u.cultivate = cv.cultivate;
    }
    const skinId = ps.skinFor(rec);
    if (skinId) u.skin = skinId;
    bench.push(u);
  }
  return bench;
}
