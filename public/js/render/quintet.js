import { createQuintetArt } from './fx/quintetArt.js';

// Jing Yuan, Imbibitor Lunae, Blade, Jingliu, Bailu. Both sides of a chess piece use the same motif.
const motifs = [
  'currency_roster_test_049',
  'hsr_imbibitor_lunae_one',
  'currency_roster_test_012',
  'currency_roster_test_025',
  'currency_roster_test_036',
];

export function createQuintetVisual(P, layer, views) {
  let canvas,
    paint,
    scene,
    start = -Infinity,
    frame = -1,
    active;
  const marks = new Map();
  // Keep live transition times even after a spent mark disappears, until a snapshot catches up.
  const transitions = new Map();
  function remove(id) {
    const mark = marks.get(id);
    if (!mark) return;
    if (mark.root && !mark.root.destroyed) mark.root.destroy({ children: true });
    marks.delete(id);
  }
  function event(kind, data, now) {
    const at = data.at ?? now;
    // Snapshot time is rounded to milliseconds, while live events use raw battle time.
    const snapshotTime = Math.round(at * 1000) / 1000;
    if (kind === 'quintetSpent') {
      transitions.set(data.id, snapshotTime);
      const mark = marks.get(data.id) || {};
      marks.set(data.id, { ...mark, count: data.count, spent: at });
      return;
    }
    const members = data.members;
    active = motifs.map((key) => members.some((u) => u.defId?.startsWith('chess_x_' + key + '_')));

    start = at;
    frame = -1;
    for (const u of members) {
      const mark = marks.get(u.id) || {};
      transitions.set(u.id, snapshotTime);
      mark.count = u.count;
      delete mark.spent;
      marks.set(u.id, mark);
    }
  }
  // Snapshots own the persistent marks. Restoring them never starts a synergy sweep or a spent pulse.
  function sync(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.ids)) return;
    const { t, ids } = snapshot;
    // A snapshot from before the last live transition must neither erase a grant nor resurrect a spend.
    for (const [id, at] of transitions) if (t >= at) transitions.delete(id);
    const pending = new Set(ids);
    for (const [id, mark] of marks) {
      if (!transitions.has(id) && mark.count && !pending.has(id)) remove(id);
    }
    for (const id of pending) {
      if (transitions.has(id)) continue;
      const mark = marks.get(id) || {};
      if (!mark.count) {
        mark.count = 1;
        delete mark.spent;
      }
      marks.set(id, mark);
    }
  }
  function update(now, vp, reduced) {
    // 3.3 battle seconds give a 1.65 s sweep at the standard 2x match speed.
    const duration = 3.3;
    const seconds = now - start;
    if (seconds >= 0 && seconds < duration && !reduced) {
      if (!scene) {
        canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 608;
        paint = createQuintetArt(canvas.getContext('2d'));
        scene = new P.Sprite(P.Texture.from(canvas));
        scene.anchor.set(0.5);
        scene.alpha = 0.86;
        layer.addChild(scene);
      }
      scene.visible = true;
      scene.position.set(vp.width * 0.5, vp.height * 0.45);
      scene.scale.set(0.9 * Math.min(vp.width / 1080, vp.height / 608));
      if (frame !== Math.floor(seconds * 30)) {
        frame = Math.floor(seconds * 30);
        const c = canvas.getContext('2d');
        c.clearRect(0, 0, 1080, 608);
        paint((seconds / duration) * 2.55, active);
        scene.texture.baseTexture.update();
      }
    } else if (scene) scene.visible = false;
    for (const [id, m] of marks) {
      const age = now - (m.spent ?? -Infinity);
      const v = views.get(id);
      if (!v || v.destroyed || v.dying > 0 || v.down || (!m.count && age > 0.53)) {
        remove(id);
        continue;
      }
      if (!v.hud || !v.hpBg) continue;
      if (!m.root) {
        m.root = new P.Container();
        m.icon = new P.Graphics();
        m.root.addChild(m.icon);
        v.hud.addChild(m.root);
      }
      const { root, icon } = m;
      const pulse = Math.min(1, Math.max(0, age / 0.53));
      root.position.set(v.hpBg.x - 14, v.hpBg.y - 5);
      root.visible = v.hpBg.visible;
      icon.clear();
      if (m.count) {
        icon.lineStyle(1, 0xffdd84).beginFill(0x30243a, 0.95).drawCircle(0, 0, 9).endFill();
      }
      const rise = m.count || reduced ? 0 : -15 * pulse;
      icon
        .lineStyle(2, 0xffdd73)
        .moveTo(-5, 5 + rise)
        .lineTo(5, -5 + rise)
        .moveTo(-5, -1 + rise)
        .lineTo(1, 5 + rise);
      icon
        .lineStyle(1, 0xfffbe4)
        .moveTo(-1, 1 + rise)
        .lineTo(5, -6 + rise);
      root.alpha = m.count ? 1 : 1 - pulse * pulse;
      if (pulse < 1 && !reduced) {
        icon.lineStyle(1.5, 0xffedac, 1 - pulse).drawCircle(0, rise, 8 + 14 * pulse);
        for (let j = 0; j < 6; j++) {
          const x = Math.cos((j * Math.PI) / 3),
            y = Math.sin((j * Math.PI) / 3),
            r = 7 + 18 * pulse;
          icon.moveTo(x * r, y * r + rise).lineTo(x * (r + 5), y * (r + 5) + rise);
        }
      }
    }
  }
  function clear() {
    for (const id of marks.keys()) remove(id);
    transitions.clear();
    start = -Infinity;
    if (scene) scene.visible = false;
  }
  function destroy() {
    clear();
    scene?.destroy({ texture: true, baseTexture: true });
    scene = null;
  }
  return { event, sync, update, remove, clear, destroy };
}
