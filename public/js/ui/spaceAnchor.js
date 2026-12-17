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

function highlightTarget(view, tile) {
  try {
    view?.highlightTiles?.(tile ? [[tile.row, tile.col]] : [], TARGET_STYLE);
  } catch {
    // The marker still works if a field renderer has no tile-highlighting hook.
  }
}

/** The pointed-to board tile, including occupied tiles. A marker never changes deployment legality. */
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

export function SpaceAnchorMarker({ view, anchor, editable, onOpen, onReposition }) {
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
        highlightTarget(view, tile);
        p.target = key;
      }
      const screen = tile && tileScreen(view, tile.row, tile.col);
      setCursor(screen ? { x: screen.x, y: screen.y } : foot);
    };
    const up = (e) => {
      const p = press.current;
      if (!p || e.pointerId !== p.id) return;
      press.current = null;
      setCursor(null);
      highlightTarget(view, null);
      if (p.moved && latest.current.editable) {
        const tile = spaceAnchorTileAt(view, e.clientX + p.dx, e.clientY + p.dy);
        if (tile) latest.current.onReposition(tile);
      } else if (!p.moved) latest.current.onOpen();
    };
    const cancel = () => {
      press.current = null;
      setCursor(null);
      highlightTarget(view, null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      highlightTarget(view, null);
    };
  }, [view]);
  if (!anchor || !g) return null;
  const size = Math.max(48, g.s * 1.3);
  return html`<button type="button" class="gm-space-anchor" aria-label=${t('界域定锚')}
    title=${t('界域定锚')} style=${{ left: `${cursor?.x ?? g.x}px`, top: `${cursor?.y ?? g.y}px`, width: `${size}px`, height: `${size}px` }}
    onPointerDown=${(e) => {
      if (e.button !== 0) return;
      e.preventDefault();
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
      <span class="gm-space-anchor__art">${art ? html`<img src=${art} alt="" draggable=${false} />` : html`<${BondGlyph} bondId=${TRAILBLAZE_SILVER_RAIL_BOND} />`}</span>
      <i class="gm-space-anchor__dir" style=${{ transform: `rotate(${DIR_DEGREES[anchor.dir] ?? 0}deg)` }} aria-hidden="true"></i>
    </button>`;
}
