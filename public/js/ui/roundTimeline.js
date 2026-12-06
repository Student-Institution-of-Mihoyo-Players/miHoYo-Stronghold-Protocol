// ui/roundTimeline.js — the round timeline of the match top bar (the Astral layout, docs/UI-STYLE.md §4): one node per
// round of the mode, as Currency Wars' node track (reference/currency-wars/png/curr_2.png): a battle, an SP draft
// (机变阶段: the mode's spRounds), the Final Assault (最终攻势: bossRound), and the Hidden Core (隐秘核心: hiddenRound) —
// that last one only once it is reached, as the top bar shows its round as ?? until then (hud.js roundText: it is a secret).
// Past rounds are dimmed, the current one is lit. Presentation only: it reads m.public and the mode's data, never the sim.
import { html } from './components.js';
import { t, N_ } from '../../../shared/i18n.js';

const int = (v) => (Number.isInteger(v) && v > 0 ? v : null);

/**
 * The timeline's nodes.
 * @param {any} mode the mode record (data.js getMode): spRounds, rounds{ n: { isSpPrepare, isBoss, isHidden } }, lastRound
 * @param {any} pub m.public: round, bossRound, hiddenRound, lastRound, phase
 * @param {{ hiddenShown?: boolean }} [opts] hiddenShown: the Hidden Core is reached (hud.js: phase HIDDEN_CORE or round > lastRound)
 * @returns {{ round: number, kind: 'battle'|'sp'|'boss'|'hidden', state: 'past'|'now'|'next' }[]}
 */
export function roundNodes(mode, pub, opts = {}) {
  const last = int(pub?.lastRound) ?? int(mode?.lastRound) ?? int(pub?.bossRound) ?? int(mode?.bossRound);
  if (!last || last > 40) return [];
  const boss = int(pub?.bossRound) ?? int(mode?.bossRound) ?? last;
  const hiddenAt = int(pub?.hiddenRound) ?? int(mode?.hiddenRound);
  const sp = new Set(Array.isArray(mode?.spRounds) ? mode.spRounds.filter((n) => Number.isInteger(n)) : []);
  const rounds = mode?.rounds && typeof mode.rounds === 'object' ? mode.rounds : {};
  const now = Math.trunc(Number(pub?.round)) || 0;
  const count = opts.hiddenShown && hiddenAt && hiddenAt > last ? hiddenAt : last;
  const out = [];
  for (let r = 1; r <= count; r += 1) {
    const rec = rounds[r] || rounds[String(r)] || {};
    const kind =
      r === hiddenAt || rec.isHidden
        ? 'hidden'
        : r === boss || rec.isBoss
          ? 'boss'
          : sp.has(r) || rec.isSpPrepare
            ? 'sp'
            : 'battle';
    out.push({ round: r, kind, state: r < now ? 'past' : r === now ? 'now' : 'next' });
  }
  return out;
}

const KIND_NAME = { sp: N_('机变阶段'), boss: N_('最终攻势'), hidden: N_('隐秘核心') };
// small line glyphs drawn here (no game asset): crossed blades, a branching path, a crown-like spike, a question mark
const GLYPH = {
  battle: html`<path d="M3 3l10 10M13 3L3 13M2.5 10.5l3 3M13.5 10.5l-3 3" />`,
  sp: html`<path d="M8 14V8M8 8L3.5 3.5M8 8l4.5-4.5M3.5 3.5h3M3.5 3.5v3M12.5 3.5h-3M12.5 3.5v3" />`,
  boss: html`<path d="M2.5 12.5h11L12 5l-2.5 3L8 3 6.5 8 4 5z" />`,
  hidden: html`<path d="M5.5 6a2.5 2.5 0 1 1 3.7 2.2C8.4 8.7 8 9.2 8 10v.6M8 12.8v.4" />`,
};

/**
 * The node track. Hidden from assistive tech (the round, phase and LP beside it say it in words: the band's role=status).
 * @param {{ nodes: ReturnType<typeof roundNodes> }} props
 */
export function RoundNodes({ nodes }) {
  if (!nodes?.length) return null;
  return html`<ol class="rtl" aria-hidden="true" data-count=${nodes.length}>
    ${nodes.map(
      (n) => html`<li key=${n.round} class=${`rtl__node rtl__node--${n.kind} is-${n.state}`} data-round=${n.round}
        title=${KIND_NAME[n.kind] ? `${t('第 {r} 回合', { r: n.round })} · ${t(KIND_NAME[n.kind])}` : t('第 {r} 回合', { r: n.round })}>
      <svg class="rtl__glyph" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${GLYPH[n.kind]}</svg>
    </li>`,
    )}
  </ol>`;
}

/**
 * Where Ready and the effects row sit in the built-in layout (css/screens/game-astral.css "the HUD layout"), from the
 * measured boxes, as the shop's tools differ in height by version and screen: Ready just above the shop's tools (or its
 * folded tab), moved left of the squad column when that column reaches down to it (short phones); the effects row just
 * above the corner buttons (two rows on a narrow phone) and above the shop's row where that row reaches under it (the
 * regulation shop spans the whole width on a phone); the alliances column ends above the effects row. Writes
 * --ready-bottom / --ready-right / --effects-bottom / --bonds-bottom (px) on the HUD layer; only the built-in layout reads them. Pure: the boxes in, the values out.
 * @param {{ hud: DOMRect|null, tools: DOMRect|null, team: DOMRect|null, corner: DOMRect|null, ready: DOMRect|null, effects?: DOMRect|null, card?: DOMRect|null, shop?: DOMRect|null, rem: number }} b
 *   `shop`: the shop's card row (.shopbar__row)
 *   `card`: the shop's store (funds) card, whose width Ready takes
 * @returns {{ readyBottom: number|null, readyRight: number|null, readyWidth: number|null, effectsBottom: number|null, bondsBottom: number|null }}
 */
export function sideSlots({ hud, tools, team, corner, ready, effects = null, card = null, shop = null, rem }) {
  if (!hud) return { readyBottom: null, readyRight: null, readyWidth: null, effectsBottom: null, bondsBottom: null };
  const gap = Math.max(6, 0.1 * rem);
  const edge = 0.3 * rem;
  // no shop on screen (scouting a teammate's board in prep: Ready stays, the shop does not): Ready sits at the bottom edge
  const readyBottom = tools ? Math.max(edge, hud.bottom - tools.top + gap) : edge;
  // one action stack: Ready shares the tools' right edge and stands over the store card's column, as wide as that card
  // (Currency Wars' Battle over its Store card; at least 2.4rem: a narrow card would make it a stub)
  let readyRight = tools ? Math.max(0, hud.right - tools.right) : edge;
  const readyWidth = tools ? Math.max(card ? card.width : 0, 2.4 * rem) : null;
  if (team && ready) {
    // `ready`: the whole wrapper (the button, the refusal reason, the ready count)
    const top = hud.bottom - readyBottom - ready.height;
    // the squad column reaches below Ready's top edge: Ready goes left of it
    if (team.bottom + gap > top && team.left < hud.right - readyRight)
      readyRight = Math.max(edge, hud.right - team.left + gap);
  }
  let effectsBottom = corner ? Math.max(rem, hud.bottom - corner.top + gap) : null;
  // the shop's row reaching under the effects' column (left of the alliances' width): the row goes above it
  const lane = hud.left + 2.3 * rem;
  if (effectsBottom != null && shop && shop.left < lane)
    effectsBottom = Math.max(effectsBottom, hud.bottom - shop.top + gap);
  // the column stops above the effects row (where it will sit), else above the corner
  const base = effectsBottom ?? (corner ? hud.bottom - corner.top : null);
  const bondsBottom = base == null ? null : base + (effects ? effects.height : 0) + gap;
  return { readyBottom, readyRight, readyWidth, effectsBottom, bondsBottom };
}
