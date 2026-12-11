// A free Trailblaze Silver Rail marker drawn above either field renderer. It is not a chess piece or a deploy slot.
import { useEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { GEO } from '../../../shared/constants.js';
import { t } from '../../../shared/i18n.js';
import { html } from './components.js';
import { BondGlyph } from './gameComponents.js';
import { tileScreen, useTileScreen } from './facingWheel.js';
import { data } from '../data.js';
import { TRAILBLAZE_SILVER_RAIL_BOND } from '../../../shared/trailblazeSilverRail.js';

const DIR_DEGREES = { UP: -90, RIGHT: 0, DOWN: 90, LEFT: 180 };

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
  useEffect(() => {
    const move = (e) => {
      const p = press.current;
      if (!p || e.pointerId !== p.id) return;
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 7) p.moved = true;
      if (p.moved && editable) setCursor({ x: e.clientX, y: e.clientY });
    };
    const up = (e) => {
      const p = press.current;
      if (!p || e.pointerId !== p.id) return;
      press.current = null;
      setCursor(null);
      if (p.moved && editable) {
        const tile = spaceAnchorTileAt(view, e.clientX, e.clientY);
        if (tile) onReposition(tile);
      } else if (!p.moved) onOpen();
    };
    const cancel = () => {
      press.current = null;
      setCursor(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [view, editable, onOpen, onReposition]);
  if (!anchor || !g) return null;
  const size = Math.max(30, g.s * 0.78);
  return html`<button type="button" class="gm-space-anchor" aria-label=${t('界域定锚')}
    title=${t('界域定锚')} style=${{ left: `${cursor?.x ?? g.x}px`, top: `${cursor?.y ?? g.y}px`, width: `${size}px`, height: `${size}px` }}
    onPointerDown=${(e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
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
