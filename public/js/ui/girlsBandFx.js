// Stage and HUD choreography in viewport pixels. Times are in seconds.
export const BAND = 'bond_x_currency_protocol_girls_band';
const rosterRoles = { '059': 'drums', '039': 'mic', '028': 'bass', '011': 'guitar' };
const namedRoles = {
  '\u706b\u82b1': 'drums',
  '\u77e5\u66f4\u9e1f': 'mic',
  '\u4e71\u7834': 'bass',
  '\u5e0c\u9732\u74e6': 'guitar',
};

/** Membership is content-driven; known performers keep their instruments across standalone plugins. */
export function bandMemberRole(chess, id, rawName = chess?.name) {
  if (!chess?.bonds?.includes(BAND)) return null;
  return namedRoles[rawName] ?? rosterRoles[/^chess_x_currency_roster_test_(\d{3})_/.exec(id)?.[1]] ?? 'mic';
}
const colors = { drums: '#ff729f', mic: '#c8a2ff', bass: '#59f3cd', guitar: '#ffcf60' };
const spectrum = [...Object.values(colors), '#74cfff'];
const tau = Math.PI * 2;
const clamp = (x) => Math.max(0, Math.min(1, x));
function oval(c, x, y, w, h, fill, stroke = false) {
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, tau);
  c.fillStyle = fill;
  c.fill();
  if (stroke) c.stroke();
}
function path(c, d, fill = false) {
  const p = new Path2D(d);
  if (fill) c.fill(p);
  c.stroke(p);
}
function note(c, x, y, size, color, angle, kind = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size);
  c.lineWidth = 1.8;
  c.strokeStyle = color;
  c.shadowColor = color;
  c.shadowBlur = 5;
  if (kind === 3 || kind === 4) {
    // Beamed eighths and sixteenths carry the layer transfer.
    oval(c, -6, 6, 3.5, 2.35, color);
    oval(c, 4, 3, 3.5, 2.35, color);
    path(c, 'M-3 6V-6L7 -9V3 M-3 -4L7 -7');
    if (kind === 4) path(c, 'M-3 -1L7 -4');
  } else {
    oval(c, -2, 4, 3.6, 2.6, color);
    if (kind === 1) path(c, 'M1 4V-8');
    else path(c, 'M1 4V-8 Q7 -6 6 -2 Q5 -4 1 -4', true);
    if (kind === 2) path(c, 'M1 -4 Q6 -2 6 1');
  }
  c.restore();
}
function instrument(c, role, color) {
  c.fillStyle = '#271632';
  c.strokeStyle = color;
  c.lineWidth = 1.9;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  if (role === 'mic') {
    path(c, 'M-4 -2 V15 M-13 17 L-4 14 L5 17');
    c.rotate(0.68);
    path(c, 'M-5 -6 L-2 12 H2 L5 -6Z', true);
    oval(c, 0, -11, 7, 7, '#271632', true);
    path(c, 'M-7 -11H7');
  } else if (role === 'drums') {
    path(c, 'M-17 11V-12 M17 11V-12 M-22 -9H-12 M12 -9H22 M-10 10L-14 16 M10 10L14 16');
    for (const x of [-6, 6]) oval(c, x, -6, 5, 5, '#271632', true);
    oval(c, 0, 6, 10, 10, '#271632', true);
    oval(c, 0, 6, 4, 4, color);
  } else {
    c.rotate(0.76);
    path(
      c,
      role === 'bass'
        ? 'M0 1Q10 9 9 -5C16 0 6 5 11 11C18 29 -22 27 -11 8Q-7 3 -11 -3Q-5 4 0 1Z'
        : 'M0 6L12 -3L7 12L13 23L0 16L-13 23L-6 5L-10 -2Z',
      true,
    );
    path(c, 'M-2 9V-17L-4 -22L2 -25V9Z M-4 12H4', true);
    if (role === 'bass') path(c, 'M2 -16H5 M2 -20H5');
  }
}
// Sample once per particle from a stable seed so frame rate never changes its path.
function scatter(c, t, seed, offset) {
  let state = (seed + offset * 937) | 0;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  for (let i = 0; i < 9; i++) {
    const u = clamp((t - 0.78 - random() * 0.24) / (0.5 + random() * 0.27));
    const drift = (random() - 0.5) * 116,
      rise = 21 + random() * 87,
      phase = random() * tau;
    const size = 0.52 + random() * 0.42;
    if (!u || u === 1) continue;
    const x = drift * (0.16 + 0.84 * Math.sqrt(u)) + 9 * Math.sin(phase + u * 4);
    const y = 9 * Math.cos(phase) - rise * u - 12 * Math.sin(Math.PI * u);
    c.save();
    c.globalAlpha *= clamp(u * 7) * clamp((1 - u) * 3);
    note(c, x, y, size * (1 - 0.42 * u * u), spectrum[(i + offset) % 5], 0.55 * Math.sin(phase + u * 3), i % 3);
    c.restore();
  }
}
function stage(c, p, t, full, seed) {
  const color = colors[p.role],
    k = Math.min(1.65, Math.max(0.58, (p.s || 64) / 64));
  c.save();
  c.translate(p.x, p.y);
  c.scale(k, k);
  c.globalAlpha = clamp(t * 5) * clamp((1.75 - t) * 1.8);
  const beam = c.createLinearGradient(0, -215, 0, 0);
  beam.addColorStop(0, color + '00');
  beam.addColorStop(0.55, color + '33');
  beam.addColorStop(1, color + '63');
  c.fillStyle = beam;
  c.beginPath();
  c.moveTo(-32, 0);
  c.lineTo(-24, -215);
  c.lineTo(-7, -215);
  c.lineTo(32, 0);
  c.fill();
  oval(c, 0, 0, 32, 10, color + '50');
  c.strokeStyle = color;
  c.lineWidth = 1.4;
  c.stroke();
  const offset = spectrum.indexOf(color);
  for (let i = 0; i < 7; i++)
    oval(c, 22 * Math.sin(i * 4 + offset), -((i * 47 + 55 * t + 19 * offset) % 110), 1.4, 1.4, color);
  if (full) {
    const burst = clamp((t - 0.81) / 0.8);
    c.translate(0, -18 - 6 * clamp(t * 3));
    c.save();
    c.globalAlpha *= clamp((t - 0.08) * 5) * clamp(1 - 4 * burst);
    c.scale(0.8 + 0.28 * burst, 0.8 + 0.28 * burst);
    c.shadowColor = '#170d24';
    c.shadowBlur = 4;
    instrument(c, p.role, color);
    c.restore();
    scatter(c, t, seed, offset);
  } else note(c, 15, -45 - 26 * t, 1.1, color, 0.24);
  c.restore();
}
// A short, fading flourish in the note's local frame.
function staff(c, point, u, color) {
  const [x, y] = point(u),
    [px, py] = point(Math.max(0, u - 0.14));
  const length = Math.min(78, Math.hypot(x - px, y - py) * 1.5);
  if (length < 4) return;
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(y - py, x - px));
  const ink = c.createLinearGradient(-length, 0, 0, 0);
  ink.addColorStop(0, color + '00');
  ink.addColorStop(0.6, color);
  ink.addColorStop(1, color + '26');
  c.strokeStyle = ink;
  c.lineWidth = 1.05;
  const fade = clamp(u * 6) * clamp((1 - u) * 5);
  for (let i = -2; i <= 2; i++) {
    c.globalAlpha = fade * (0.83 - 0.12 * Math.abs(i));
    const h = i * 4.6;
    c.beginPath();
    c.moveTo(-length, h + 8);
    c.bezierCurveTo(-length * 0.62, h - 14, -length * 0.4, h + 9, 0, h * 0.35);
    c.stroke();
  }
  c.fillStyle = '#fff5da';
  for (let i = 0; i < 3; i++) {
    const phase = (u * 3 + i * 0.33) % 1;
    c.globalAlpha = fade * Math.sin(phase * Math.PI);
    c.save();
    c.translate(-length * phase, (i % 2 ? 1 : -1) * (6 + phase * 12));
    c.scale(0.55, 0.9);
    c.fill(new Path2D('M0 -5 Q0 0 4 0 Q0 0 0 5 Q0 0 -4 0 Q0 0 0 -5'));
    c.restore();
  }
  c.restore();
}
const baseDuration = 1.8;
export const bandDuration = (full) => (full ? 2.6 : baseDuration);

export function drawBand(c, elapsed, { members = [], seed = 42, full = false, from = null, targets = [], gain = 2 }) {
  const t = elapsed * (baseDuration / bandDuration(full));
  for (const p of members) stage(c, p, t, full, seed);
  if (!from) return;
  const dir = from.y < 105 ? 1 : -1;
  if (full && t < 0.78) {
    c.save();
    c.lineWidth = 2.5;
    c.globalAlpha = 1 - t / 0.78;
    spectrum.forEach((color, i) => {
      c.strokeStyle = color;
      c.beginPath();
      c.arc(from.x, from.y, 18 + 56 * t, (i * tau) / 5 + t, ((i + 1) * tau) / 5 + t);
      c.stroke();
    });
    c.restore();
  }
  const distanceFromBand = (p) => Math.hypot(p.x - from.x, p.y - from.y);
  const ordered = full ? [...targets].sort((a, b) => distanceFromBand(b) - distanceFromBand(a)) : targets;
  ordered.forEach((to, i) => {
    const dx = to.x - from.x,
      dy = to.y - from.y;
    const self = Math.hypot(dx, dy) < 2;
    // The Astral strip is a column. Bend into the field instead of crossing the badges.
    const vertical = Math.abs(dy) > Math.abs(dx);
    const margin = full && vertical ? Math.min(150, Math.max(0, (from.right ?? from.x) - from.x)) : 0;
    const distance = Math.hypot(dx, dy);
    const bend = full && vertical ? margin + 16 + Math.min(98, distance * 0.4) : 32 + Math.min(50, distance * 0.16);
    const delay = full ? i * Math.min(0.16, 0.32 / Math.max(1, targets.length - 1)) : 0;
    const count = full ? 1 : 3;
    for (let j = 0; j < count; j++) {
      const u = (t - j * 0.115 - delay) / 0.72;
      if (u < 0 || u > 1) continue;
      const point = (v) => {
        if (full && vertical) {
          const lift = Math.sign(dy) * Math.min(38, Math.min(from.y, to.y) * 0.45);
          return [
            from.x + dx * v + bend * 4 * v * (1 - v),
            from.y + dy * v * v * (3 - 2 * v) - lift * Math.sin(v * tau),
          ];
        }
        return [
          from.x + dx * v + (self ? 24 * Math.sin(tau * v) : vertical ? 4 * v * (1 - v) * bend : 0),
          from.y + dy * v + dir * 4 * v * (1 - v) * (self ? 58 : vertical ? 0 : bend),
        ];
      };
      const color = spectrum[full ? i % 5 : j % 2];
      c.save();
      c.strokeStyle = color;
      c.lineWidth = 1.6;
      c.globalAlpha = 0.58;
      if (full) {
        staff(c, point, u, color);
      } else {
        c.beginPath();
        for (let l = 9; l >= 0; l--) {
          const [x, y] = point(Math.max(0, u - l * 0.021));
          c.lineTo(x, y);
        }
        c.stroke();
      }
      c.globalAlpha = 1;
      const [x, y] = point(u);
      note(c, x, y, full ? 1.15 : 1, color, full ? 0.12 * Math.sin(u * tau) : 0.26, full ? 3 + (i % 2) : 0);
      c.restore();
    }
    const hit = t - 0.72 - delay;
    if (hit < 0 || hit > 0.75) return;
    c.save();
    c.globalAlpha = 1 - hit / 0.75;
    c.strokeStyle = full ? spectrum[i % 5] : colors.drums;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(to.x, to.y, 16 + hit * 32, 0, tau);
    c.stroke();
    if (!full) {
      c.font = 'bold 19px sans-serif';
      c.textAlign = 'center';
      c.fillStyle = '#ffe3f2';
      c.shadowColor = '#b60074';
      c.shadowBlur = 5;
      c.fillText('+' + gain, to.x, to.y + 5 + dir * (24 + hit * 28));
    }
    c.restore();
  });
}
