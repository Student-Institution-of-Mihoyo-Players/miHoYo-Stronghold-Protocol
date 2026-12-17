// All distances are screen pixels relative to the ring at rest. Sample the
// same accelerating trajectory for the hull and exhaust, independent of FPS.
const CHARGE_MS = 220;
const TRAVEL_MS = 880;
const FLIGHT_MS = CHARGE_MS + TRAVEL_MS;
const point = (t, w, h) => [w * 0.78 * t * t, -h * (0.19 * t * t + 1.06 * t ** 3.8)];

export function flightFrame(ms, w, h, size) {
  const t = Math.min(1, Math.max(0, (ms - CHARGE_MS) / TRAVEL_MS));
  const charge = Math.min(1, Math.max(0, ms / CHARGE_MS));
  const dip = size * 0.06 * Math.sin((charge * Math.PI) / 2) ** 2;
  const [x, rise] = point(t, w, h);
  const y = dip + rise;
  const scale = 1 + 2.4 * t * t;
  const tilt = (-Math.atan2(h * (0.38 + 4.028 * t ** 1.8), 1.56 * w) * 180) / Math.PI;
  const angle = (tilt + 27) * Math.min(1, t * 2.5) - 3 * charge * Math.max(0, 1 - t * 4);
  const left = [],
    right = [];
  // Keep only the recent wake. At ignition this is a short point, at speed a long ribbon.
  const age = Math.min(t, 0.31);
  const radius = size * 0.064 * scale * Math.min(1, t * 5);
  for (let i = 0; i <= 24; i++) {
    const fraction = i / 24;
    const past = t - age * fraction;
    const [px, altitude] = point(past, w, h);
    const py = dip + altitude;
    const tangent = Math.atan2(-h * (0.38 + 4.028 * past ** 1.8), 1.56 * w);
    const r = radius * (1 - fraction) ** 1.35;
    const nx = -Math.sin(tangent) * r,
      ny = Math.cos(tangent) * r;
    left.push([px + nx, py + ny]);
    right.push([px - nx, py - ny]);
  }
  return { x, y, angle, scale, left, right, opacity: Math.min(1, Math.max(0, t * 13), (1 - t) * 5) };
}

export function paintFlight(body, ms, w, h, size) {
  const hull = body.querySelector('.gm-skiff-flight');
  const jet = body.querySelector('.gm-skiff-jet');
  const { x, y, angle, scale, left, right, opacity } = flightFrame(ms, w, h, size);
  body.style.setProperty('--skiff-ms', ms + 'ms');
  hull.style.transform = 'translate(' + x + 'px,' + y + 'px) rotate(' + angle + 'deg) scale(' + scale + ')';
  hull.style.visibility = ms >= FLIGHT_MS ? 'hidden' : '';
  jet.style.opacity = opacity;
  const edge = (factor) =>
    left.map(([x, y], i) => {
      const [u, v] = right[i];
      return ((x + u + (x - u) * factor) / 2).toFixed(1) + ',' + ((y + v + (y - v) * factor) / 2).toFixed(1);
    });
  for (const [i, factor] of [1.38, 0.79, 0.34].entries()) {
    const path = edge(factor).join(' L') + ' L' + edge(-factor).reverse().join(' L');
    jet.children[i].setAttribute('d', 'M' + path + 'Z');
  }
  jet.children[3].setAttribute('d', 'M' + edge(1.6).join(' L') + ' M' + edge(-1.6).join(' L'));
}

export function launchSkiff(body, onIgnition) {
  if (!body || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const hull = body.querySelector('.gm-skiff-flight');
  const size = body.getBoundingClientRect().width;
  const start = performance.now();
  let raf;
  let ignited = false;
  function frame(now) {
    const ms = Math.max(0, now - start);
    if (!ignited && ms >= CHARGE_MS && ms < FLIGHT_MS) {
      ignited = true;
      onIgnition?.();
    }
    paintFlight(body, ms, window.innerWidth, window.innerHeight, size);
    if (ms < FLIGHT_MS) raf = requestAnimationFrame(frame);
  }
  frame(start);
  return () => {
    cancelAnimationFrame(raf);
    body.style.removeProperty('--skiff-ms');
    hull.style.transform = '';
    hull.style.visibility = '';
  };
}
