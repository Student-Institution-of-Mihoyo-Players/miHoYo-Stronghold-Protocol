import { pieceTile } from '../render/drag.js';
import { tileScreen } from './facingWheel.js';
import { deployFieldOf, fieldTile } from './gameLogic/camera.js';
import { VOYAGER, chooseChart, drawVoyager, duration } from './voyagerFx.js';

function badges(gains) {
  const strip = document.querySelector('#match-bond-strip .bstrip:not(.is-other)');
  const targets = [],
    anchors = [];
  let vertical = true,
    edge;
  let from;
  if (strip) {
    const bounds = strip.getBoundingClientRect();
    vertical = getComputedStyle(strip).flexDirection === 'column';
    edge = vertical
      ? bounds.left < innerWidth / 2
        ? bounds.right
        : bounds.left
      : bounds.top < innerHeight / 2
        ? bounds.bottom
        : bounds.top;
    for (const slot of strip.querySelectorAll('[data-bond]')) {
      const id = slot.dataset.bond;
      const add = gains.get(id);
      if (!add && id !== VOYAGER && !slot.classList.contains('is-active')) continue;
      const r = slot.querySelector('.bond__disc')?.getBoundingClientRect();
      if (!r?.width) continue;
      const x = r.left + r.width / 2,
        y = r.top + r.height / 2;
      const visible = x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
      const pos = {
        id,
        x: Math.max(bounds.left, Math.min(bounds.right, x)),
        y: Math.max(bounds.top, Math.min(bounds.bottom, y)),
      };
      if (id === VOYAGER) from = pos;
      if (visible) anchors.push(pos);
      if (add && visible)
        targets.push({ ...pos, add, labelX: Math.min(innerWidth - 34, vertical ? bounds.right + 5 : x + 18) });
    }
  }
  return { from, targets, anchors, vertical, edge, width: innerWidth, height: innerHeight };
}

// Prep tileScreen already maps board coordinates onto the boss half. After enterBattle it expects field coordinates.
export function voyagerActorScreen(view, piece, deployField, mode) {
  if (mode !== 'prep' && (mode !== 'battle' || piece.area !== 'board')) return null;
  const tile = pieceTile(piece);
  if (!tile) return null;
  const [row, col] = mode === 'battle' ? fieldTile(deployField, tile.row, tile.col) : [tile.row, tile.col];
  const pos = tileScreen(view, row, col);
  return pos ? { ...pos, y: pos.y - (pos.s || 64) * 1.05 } : null;
}

// Capture the prep layout and side before combat replaces them. Follow the camera through the transition.
export function listenVoyager(net, live) {
  let stop;
  const off = net.on('m.voyager', (msg) => {
    const state = live.current;
    if (
      msg.playerId !== state.myId ||
      state.watchingOther ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    stop?.();
    const pieces = msg.uids.map((uid) => state.placeCtx.pieces.get(uid)).filter(Boolean);
    const deployField = deployFieldOf(state.pub, state.myId);
    const chart = chooseChart();
    const gains = new Map(msg.gains.map((g) => [g.bondId, g.add]));
    const canvas = document.createElement('canvas');
    const c = canvas.getContext('2d');
    if (!c) return;
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:90';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    let raf, start;
    stop = () => {
      cancelAnimationFrame(raf);
      canvas.remove();
    };
    function frame(now) {
      const { view, watchingOther, myId, renderMode } = live.current;
      start ??= now;
      const t = (now - start) / 1000;
      if (t >= duration || watchingOther || myId !== msg.playerId) return stop();
      const scale = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(innerWidth * scale),
        h = Math.round(innerHeight * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        c.scale(scale, scale);
      }
      const actors = [];
      for (const p of pieces) {
        const pos = voyagerActorScreen(view, p, deployField, renderMode());
        if (pos) actors.push(pos);
      }
      c.clearRect(0, 0, innerWidth, innerHeight);
      drawVoyager(c, t, { ...badges(gains), actors, chart });
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  });
  return () => {
    off();
    stop?.();
  };
}
