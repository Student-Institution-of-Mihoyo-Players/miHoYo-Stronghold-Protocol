// A free Trailblaze Silver Rail marker drawn above either field renderer. It is not a chess piece or a deploy slot.
import { useEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { GEO } from '../../../shared/constants.js';
import { t } from '../../../shared/i18n.js';
import { html } from './components.js';
import { BondGlyph } from './gameComponents.js';
import { tileScreen, useTileScreen } from './facingWheel.js';
import { data } from '../data.js';
import { trainInterval, TRAILBLAZE_SILVER_RAIL_BOND } from '../../../shared/trailblazeSilverRail.js';

// Seven segments clockwise from the top edge, with the middle bar last.
const SEGMENTS = [
  'M2 1h10l-1.5 1.5h-7z',
  'M13 2v9l-1.5-1.5v-6z',
  'M13 13v9l-1.5-1.5v-6z',
  'M2 23h10l-1.5-1.5h-7z',
  'M1 13v9l1.5-1.5v-6z',
  'M1 2v9l1.5-1.5v-6z',
  'M2 12l1-1h8l1 1-1 1H3z',
];
const DIGITS = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];

function digit(n, x) {
  return html`<g transform=${'translate(' + x + ' 0)'}>${SEGMENTS.map((d, i) => html`<path d=${d} opacity=${DIGITS[n] & (1 << i) ? 1 : 0.1} />`)}</g>`;
}

export function railSeconds(prep, clocks, playerId) {
  if (prep) {
    const rail = prep.find((b) => b.bondId === TRAILBLAZE_SILVER_RAIL_BOND && b.active);
    return rail ? Math.ceil(trainInterval(rail.layers ?? 0)) : null;
  }
  return clocks?.find(([id]) => id === playerId)?.[1] ?? null;
}

export function RailClock({ prep, clocks, playerId }) {
  const seconds = railSeconds(prep, clocks, playerId);
  if (seconds == null) return null;
  const emblem = data.get('assets')?.ui?.['trailblaze-path'];
  return html`<div class="gm-rail-clock" role="timer" aria-label=${seconds ? t('列车发车倒计时：{n} 秒', { n: seconds }) : t('列车行驶中')}>
    ${emblem && html`<img src=${emblem} alt="" />`}
    <svg viewBox="0 0 32 24" aria-hidden="true">
      ${seconds ? [digit(Math.floor(seconds / 10), 1), digit(seconds % 10, 17)] : html`<path d="M3 5h5l7 7-7 7H3l7-7zm13 0h5l7 7-7 7h-5l7-7z" />`}
    </svg>
  </div>`;
}

const DIR_DEGREES = { UP: -90, RIGHT: 0, DOWN: 90, LEFT: 180 };
const TARGET_STYLE = Object.freeze({ group: 'spaceAnchorTarget', color: 0xffffff, fill: 0.22, line: 1 });

export function highlightTarget(view, tile, radius = 0) {
  try {
    if (radius) {
      const tiles = [];
      if (tile)
        for (let row = tile.row - radius; row <= tile.row + radius; row++)
          for (let col = tile.col - radius; col <= tile.col + radius; col++)
            if (
              row >= GEO.NORMAL_RECT.r0 &&
              row <= GEO.NORMAL_RECT.r1 &&
              col >= GEO.NORMAL_RECT.c0 &&
              col <= GEO.NORMAL_RECT.c1
            )
              tiles.push([row, col]);
      view?.highlightTiles?.(tiles, { group: 'gardenRally', color: 0x70edcc, fill: 0.22, line: 1 });
      return;
    }
    view?.highlightTiles?.(tile ? [[tile.row, tile.col]] : [], TARGET_STYLE);
  } catch {
    // The marker still works if a field renderer has no tile-highlighting hook.
  }
}

/** The pointed-to board tile, including occupied tiles. The server validates the drop for each marker type. */
export function spaceAnchorTileAt(view, x, y) {
  let nearest = null;
  let distance = Infinity;
  for (let row = GEO.FIELD.r0; row <= GEO.FIELD.r1; row++) {
    for (let col = GEO.FIELD.c0; col <= GEO.FIELD.c1; col++) {
      const g = tileScreen(view, row, col);
      if (!g) continue;
      const d = Math.hypot(x - g.x, y - g.y);
      if (d < distance && d <= g.s * 0.7) {
        nearest = { row, col };
        distance = d;
      }
    }
  }
  return nearest;
}

// Project the four stone borders onto the tile, keeping the flag upright.
function GardenRally({ bondId, screen }) {
  const [tl, tr, br, bl] = screen.poly?.map(([x, y]) => [
    50 + (100 * (x - screen.x)) / screen.s,
    50 + (100 * (y - screen.y)) / screen.s,
  ]) ?? [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ];
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const point = (u, v) => mix(mix(tl, tr, u), mix(bl, br, u), v);
  // Fixed silhouettes keep the masonry stable when the point moves or the view redraws.
  const cuts = [
    ['M1 5L5 1H12L15 3V9L11 12H3L1 10Z', 'M1 5L5 1H12L9 3L6 3L1 8Z', '#e1e5e9'],
    ['M1 3L4 1L12 2L15 6L14 11L6 12L1 9Z', 'M1 3L4 1L12 2L5 4L1 7Z', '#f4f4ee'],
    ['M1 6L3 2L10 1L15 4L14 9L9 12L2 11Z', 'M1 6L3 2L10 1L13 3L5 4L2 8Z', '#c2cbd3'],
    ['M1 4L3 2L13 1L15 4L14 10L12 12L5 11L1 8Z', 'M1 4L3 2L13 1L10 4H4L1 7Z', '#d4d9dd'],
  ];
  const stone = (u, v, w, h, variant) => {
    const [face, glint, tone] = cuts[variant];
    const a = point(u, v),
      b = point(u + w, v),
      c = point(u, v + h);
    const axis = (p) => p.map((n, i) => (n - a[i]) / 16);
    return html`<g transform=${'matrix(' + [...axis(b), ...axis(c), ...a].join(' ') + ')'} stroke-linejoin="round">
      <path d=${face} transform="translate(0 3)" fill="#78818e" stroke="#333b48" stroke-width="2"/>
      <path d=${face} fill=${tone} stroke="#424957" stroke-width="1.5"/>
      <path d=${glint} fill="#fff"/>
      <path d="M14 6L14 9L10 11L12 8Z" fill="#9ea9b5"/>
    </g>`;
  };
  const row = (v, widths, variants) => {
    let x = 0;
    return widths.map((width, i) => {
      const block = stone(x / 100, v, width / 100, 0.19, variants[i]);
      x += width;
      return block;
    });
  };
  const leaves = ([
    x,
    y,
    angle,
    size,
  ]) => html`<g transform=${`translate(${x} ${y}) rotate(${angle}) scale(${size})`} stroke="#204c3e" stroke-width="1.4" stroke-linejoin="round">
    <path d="M0 4Q-13 4 -15 -8Q-4 -10 0 4" fill="#67b64d"/>
    <path d="M0 4Q-7 -8 2 -17Q11 -7 0 4" fill="#9bd954"/>
    <path d="M0 4Q4 -9 15 -8Q13 5 0 4" fill="#41a876"/>
    <path d="M-12 -6Q-6 -5 -2 1M2 -13L1 -5M5 0L11 -5" stroke="#d5ec83" stroke-linecap="round" fill="none"/>
  </g>`;
  const flower = ([
    x,
    y,
    size,
    angle,
    color,
    shade,
  ]) => html`<g transform=${`translate(${x} ${y}) rotate(${angle}) scale(${size})`}>
    <path d="M-4 -5C-5 -13 5 -13 4 -5C12 -9 14 2 6 2C12 9 2 13 0 6C-3 13 -12 8 -6 2C-14 1 -12 -9 -4 -5Z" fill=${shade} stroke="#553b36" stroke-width="1.5"/>
    <path d="M-4 -5C-4 -12 4 -12 4 -5Q1 -4 0 -1Q-1 -4 -4 -5M4 -5C11 -8 12 -1 7 0L2 0M-4 -5C-11 -8 -12 -1 -7 0L-2 0M1 3Q3 10 7 6L5 2M-1 3Q-3 10 -7 6L-5 2" fill=${color}/>
    <circle r="3.8" fill="#de7726"/><circle cy="-1" r="3" fill="#ffe067"/><circle cx="-1" cy="-2" r="1" fill="#fff8ce"/>
  </g>`;
  return html`<svg viewBox="0 0 100 100" aria-hidden="true">
    <polygon points=${[tl, tr, br, bl].join(' ')} fill="#383e45"/>
    <polygon points=${[point(0.04, 0.06), point(0.96, 0.06), point(0.96, 0.94), point(0.04, 0.94)].join(' ')} fill="#326746"/>
    ${row(0, [18, 13, 21, 16, 13, 19], [0, 2, 1, 3, 0, 1])}
    ${stone(0, 0.19, 0.15, 0.17, 3)}${stone(0, 0.36, 0.13, 0.12, 1)}${stone(0, 0.48, 0.15, 0.2, 2)}${stone(0, 0.68, 0.14, 0.13, 0)}
    ${stone(0.85, 0.19, 0.15, 0.13, 2)}${stone(0.86, 0.32, 0.14, 0.2, 0)}${stone(0.85, 0.52, 0.15, 0.13, 1)}${stone(0.86, 0.65, 0.14, 0.16, 3)}
    ${[
      [24, 35, -24, 0.85],
      [54, 42, -8, 0.88],
      [73, 42, 34, 1],
      [30, 54, -12, 1],
      [61, 58, 24, 1.15],
    ].map(leaves)}
    <g transform="translate(0,-17)">
    <path d="M42 72V9" stroke="#3f2a2a" stroke-width="7" stroke-linecap="round"/>
    <path d="M42 70V9" stroke="#eaa653" stroke-width="3.5"/>
    <path d="M44 10Q56 5 74 10L94 10L85 26L94 43Q82 45 68 42Q56 39 44 44Z" fill="#126759" stroke="#342f30" stroke-width="5" stroke-linejoin="round"/>
    <path d="M44 10Q56 5 74 10L94 10L85 26L94 43Q82 45 68 42Q56 39 44 44Z" fill="none" stroke="#ffda76" stroke-width="2.5"/>
    <path d="M41 1L47 7L42 14L36 8Z" fill="#ffda76" stroke="#694529" stroke-width="2"/>
    </g>
    ${[
      [24, 69, -28, 0.92],
      [43, 68, 18, 1],
      [62, 72, 8, 0.9],
      [77, 63, 28, 0.85],
    ].map(leaves)}
    ${[
      [23, 31, 0.56, -12, '#fffbe7', '#fbc476'],
      [32, 44, 1.04, -16, '#ffb5bc', '#ed557a'],
      [54, 41, 0.72, 17, '#fffef5', '#ffd38e'],
      [73, 45, 0.94, 8, '#ffda6e', '#ff9044'],
      [22, 57, 0.61, -8, '#ffdb88', '#ff9251'],
      [45, 61, 1.08, 12, '#fffdf4', '#ffd7ad'],
      [65, 61, 0.83, -14, '#ffb3cb', '#ef5989'],
    ].map(flower)}
    <path d="M30 61l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z M79 52l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z M56 50l1 2 2 1-2 1-1 2-1-2-2-1 2-1Z" fill="#fff9aa"/>
    ${row(0.81, [15, 21, 13, 18, 19, 14], [1, 3, 0, 2, 1, 0])}
  </svg><${BondGlyph} bondId=${bondId} />`;
}

export function SpaceAnchorMarker({ view, anchor, editable, onOpen, onReposition, gardenId = null }) {
  const radius = gardenId ? (anchor?.radius ?? 0) : 0;
  const label = gardenId ? t('奇美拉集合点') : t('界域定锚');
  const g = useTileScreen(view, anchor?.row, anchor?.col);
  const press = useRef(null);
  const [cursor, setCursor] = useState(null);
  const art = data.get('assets')?.ui?.['space-anchor'] || null;
  const latest = useRef({ editable, onOpen, onReposition });
  latest.current = { editable, onOpen, onReposition };
  useEffect(() => {
    const move = (e) => {
      const p = press.current;
      if (!p || e.pointerId !== p.id) return;
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 7) p.moved = true;
      if (!p.moved || !latest.current.editable) return;
      const foot = { x: e.clientX + p.dx, y: e.clientY + p.dy };
      const tile = spaceAnchorTileAt(view, foot.x, foot.y);
      const key = tile ? `${tile.row},${tile.col}` : null;
      if (key !== p.target) {
        highlightTarget(view, tile, radius);
        p.target = key;
      }
      const screen = tile && tileScreen(view, tile.row, tile.col);
      setCursor(screen || foot);
    };
    const up = (e) => {
      const p = press.current;
      if (!p || e.pointerId !== p.id) return;
      press.current = null;
      setCursor(null);
      highlightTarget(view, null, radius);
      if (p.moved && latest.current.editable) {
        const tile = spaceAnchorTileAt(view, e.clientX + p.dx, e.clientY + p.dy);
        if (tile) latest.current.onReposition(tile);
      } else if (!p.moved) latest.current.onOpen();
    };
    const cancel = () => {
      press.current = null;
      setCursor(null);
      highlightTarget(view, null, radius);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      highlightTarget(view, null, radius);
    };
  }, [view, radius]);
  if (!anchor || !g) return null;
  const screen = cursor?.poly ? cursor : g;
  const size = gardenId ? screen.s : Math.max(48, g.s * 1.3);
  return html`<button type="button" class=${gardenId ? 'gm-space-anchor gm-garden-rally' : 'gm-space-anchor'} aria-label=${label}
    onPointerEnter=${() => {
      if (radius && !press.current) highlightTarget(view, anchor, radius);
    }}
    onPointerLeave=${() => {
      if (radius && !press.current) highlightTarget(view, null, radius);
    }}
    title=${label} style=${{ left: `${cursor?.x ?? g.x}px`, top: `${cursor?.y ?? g.y}px`, width: `${size}px`, height: `${size}px` }}
    onPointerDown=${(e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (radius) highlightTarget(view, anchor, radius);
      press.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        dx: g.x - e.clientX,
        dy: g.y - e.clientY,
        moved: false,
      };
    }}
    onContextMenu=${(e) => {
      e.preventDefault();
      onOpen();
    }}
    onKeyDown=${(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onOpen();
      }
    }}>
      ${
        gardenId
          ? html`<${GardenRally} screen=${screen} bondId=${gardenId} />`
          : html`<span class="gm-space-anchor__art">${art ? html`<img src=${art} alt="" draggable=${false} />` : html`<${BondGlyph} bondId=${TRAILBLAZE_SILVER_RAIL_BOND} />`}</span>
      <i class="gm-space-anchor__dir" style=${{ transform: `rotate(${DIR_DEGREES[anchor.dir] ?? 0}deg)` }} aria-hidden="true"></i>`
      }
    </button>`;
}
