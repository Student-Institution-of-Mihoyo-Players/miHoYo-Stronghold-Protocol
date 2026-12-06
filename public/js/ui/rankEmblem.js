// ui/rankEmblem.js — the emblem the built-in look draws on 选择模拟协议 and 选择同盟方式 (screens/lobby.js), where the
// official-art look shows the event's pictures (the ship of 选择模拟协议, the radar of 选择同盟方式): a faceted gem on a
// hexagonal plate inside a bracketed ring, after Currency Wars' rank emblem (reference/currency-wars/png/curr_14.png, the
// Jade Steel gem; gitignored). An original drawing, no game art. The gem takes `color` (the selected difficulty's colour
// on 选择模拟协议, the accent on 选择同盟方式); styles: css/screens/menus-astral.css (.remb). Decorative (aria-hidden).
import { html } from './components.js';

/** A regular hexagon, pointy at the top: its points at radius r. */
const hex = (r) =>
  [0, 1, 2, 3, 4, 5].map((k) => {
    const a = (Math.PI / 3) * k - Math.PI / 2;
    return [Math.round(Math.cos(a) * r * 10) / 10, Math.round(Math.sin(a) * r * 10) / 10];
  });
const OUTER = hex(48);
const INNER = hex(22);
const PLATE = hex(60);
const pts = (list) => list.map((p) => p.join(',')).join(' ');
/** The six facets between the gem's edge and its table, lit from the top left (brightest first in .remb__f1…f6). */
const FACETS = OUTER.map((p, k) => pts([p, OUTER[(k + 1) % 6], INNER[(k + 1) % 6], INNER[k]]));

/** @param {{ class?: string, variant?: 'rank' | 'link' }} props */
export function RankEmblem({ class: cls = '', variant = 'rank' } = {}) {
  return html`<svg class=${`remb remb--${variant} ${cls}`} viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
    <circle class="remb__halo" r="64" />
    <circle class="remb__ring" r="76" />
    <circle class="remb__edge" r="85" />
    <circle class="remb__edge" r="67" />
    <path class="remb__bracket" d="M-70.5-59.1A92 92 0 0 0-70.5 59.1M70.5-59.1A92 92 0 0 1 70.5 59.1" />
    <path class="remb__notch" d="M0-93 7-84 0-75-7-84zM0 93 7 84 0 75-7 84z" />
    <polygon class="remb__plate" points=${pts(PLATE)} />
    <g class="remb__gem">
      ${FACETS.map((p, k) => html`<polygon key=${k} class=${`remb__f remb__f${k + 1}`} points=${p} />`)}
      <polygon class="remb__table" points=${pts(INNER)} />
      <path class="remb__glint" d="M-30-31 0-48 6-44-24-27z" />
      ${variant === 'link' ? html`<g class="remb__mark"><circle cx="-6" r="9" /><circle cx="6" r="9" /></g>` : null}
    </g>
  </svg>`;
}
