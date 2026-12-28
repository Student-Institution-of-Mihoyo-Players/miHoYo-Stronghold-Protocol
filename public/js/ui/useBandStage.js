import { useEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { tileScreen } from './facingWheel.js';
import { BAND, bandDuration, drawBand, bandMemberRole } from './girlsBandFx.js';
import { net } from '../net.js';

import { data } from '../data.js';

function discs() {
  const strip = document.querySelector('#match-bond-strip .bstrip:not(.is-other)');
  const points = new Map();
  if (!strip) return points;
  const bounds = strip.getBoundingClientRect();
  for (const slot of strip.querySelectorAll('[data-bond]')) {
    const r = slot.querySelector('.bond__disc')?.getBoundingClientRect();
    if (!r?.width) continue;
    const x = r.left + r.width / 2,
      y = r.top + r.height / 2;
    // Keep cues for scrolled-out badges at the nearest edge of the strip.
    points.set(slot.dataset.bond, {
      x: Math.max(bounds.left, Math.min(bounds.right, x)),
      right: bounds.right,
      y: Math.max(bounds.top, Math.min(bounds.bottom, y)),
    });
  }
  return points;
}

function play(scene) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  if (!c) return;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = innerWidth * scale;
  canvas.height = innerHeight * scale;
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:90';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  c.scale(scale, scale);
  const start = performance.now();
  let raf;
  function stop() {
    cancelAnimationFrame(raf);
    canvas.remove();
  }
  function frame(now) {
    const t = (now - start) / 1000;
    const frameScene = scene();
    if (t >= bandDuration(frameScene.full)) return stop();
    c.clearRect(0, 0, innerWidth, innerHeight);
    drawBand(c, t, frameScene);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return stop;
}

// Solo is decided before the prep snapshot. Keep the server's choice until the own strip mounts.
export function useBandStage({ myId, view, prep, round, strip, pieces, stripReady, combat, battle }) {
  const [solo, setSolo] = useState(null);
  useEffect(
    () =>
      net.on('m.layer', (msg) => {
        if (msg.girlsBand && msg.playerId === myId) setSolo(msg);
      }),
    [myId],
  );
  const ownPrep = prep && strip.self;
  const tier = ownPrep && strip.bonds.find((b) => b.bondId === BAND && b.active)?.tier;
  const shown = useRef(null);
  const board = useRef(pieces);
  board.current = pieces;
  useEffect(() => {
    if (!ownPrep || !view) return;
    if (!tier) {
      shown.current = null;
      return;
    }
    const key = round + '-' + tier;
    if (shown.current === key) return;
    shown.current = key;
    const seed = Math.floor(performance.now());
    return play(() => {
      const members = [];
      for (const e of board.current.values()) {
        if (e.area !== 'board') continue;
        const id = e.piece.id;
        const role = bandMemberRole(data.lookup('chess', id), id, data.lookupRaw('chess', id)?.name);
        if (!role) continue;
        const pos = tileScreen(view, e.row, e.col);
        if (pos) members.push({ ...pos, role });
      }
      return { members, seed, full: tier === 2 };
    });
  }, [view, tier, ownPrep, round]);

  const ensemble = combat && !battle?.done ? battle?.ensemble?.[strip.ownerId] : undefined;
  const battleId = stripReady && strip.self && ensemble ? battle.battleId : null;
  const played = useRef(null);
  const winner = ownPrep ? solo : null;
  useEffect(() => {
    if (!solo) return;
    const timer = setTimeout(() => setSolo(null), bandDuration(false) * 1000 + 50);
    return () => clearTimeout(timer);
  }, [solo]);
  useEffect(() => {
    if (!winner && (!battleId || played.current === battleId)) return;
    if (!winner) played.current = battleId;
    const ids = winner ? [winner.bondId] : ensemble;
    return play(() => {
      const slots = discs();
      return {
        from: slots.get(BAND),
        targets: ids.map((id) => slots.get(id)).filter(Boolean),
        gain: winner?.add,
        full: !winner,
      };
    });
  }, [battleId, winner]);
  return ensemble;
}
