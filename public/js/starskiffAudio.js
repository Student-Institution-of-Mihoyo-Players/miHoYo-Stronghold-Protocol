// Original mono cues. Only the targeting window follows simulation speed.
export const SKIFF_HZ = 44100;
export const SKIFF_GAIN = { skiffLock: 0.88, skiffLaser: 0.62, skiffLaunch: 0.52 };
const TAU = 2 * Math.PI;
const sine = (cycles) => Math.sin(TAU * cycles);
export function skiffSamples(kind, speed = 1) {
  const wind = kind === 'skiffLaunch',
    lock = kind === 'skiffLock';
  const duration = wind ? 0.88 : lock ? 0.5 / speed : 0.54;
  const samples = new Float32Array(Math.round(duration * SKIFF_HZ));
  let seed = 257,
    low = 0,
    mid = 0,
    band = 0,
    resonance = 0,
    air = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / SKIFF_HZ,
      u = t / duration;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    low += 0.024 * (noise - low);
    mid += 0.22 * (noise - mid);
    let v;
    if (wind) {
      // A broad, low-passed air rush with a gentle Doppler transition.
      const pass = 0.5 + 0.5 * Math.tanh((u - 0.62) * 7);
      const hz = 290 + 590 * u - 550 * pass;
      const f = 2 * Math.sin((Math.PI * hz) / SKIFF_HZ);
      resonance += f * band;
      band += f * (noise - resonance - 0.42 * band);
      air += 0.14 * (0.29 * band + 0.17 * mid + 0.66 * low - air);
      const envelope = Math.sin(Math.PI * u) ** 1.6 * (0.66 + 0.64 * u);
      v = envelope * air;
    } else if (lock) {
      // A low electronic pulse settling from 235 to 165 Hz.
      const length = Math.min(0.22, duration);
      const z = Math.min(1, t / length);
      const phase = 165 * t + 14 * length * (1 - Math.exp(-5 * z));
      const attack = Math.sin((Math.min(1, z / 0.16) * Math.PI) / 2) ** 2;
      const fade = Math.cos((z * Math.PI) / 2) ** 3;
      v = 0.14 * attack * fade * (sine(phase) + 0.22 * sine(2 * phase) + 0.06 * sine(3 * phase));
    } else {
      // A heavy resonant hum. Slightly offset harmonics beat under the sustained beam.
      const phase = 69 * t + 0.95 * (1 - Math.exp(-t * 43)) - 3.6 * t * t;
      const core = 0.44 * sine(phase) + 0.21 * sine(2 * phase) + 0.115 * sine(3 * phase);
      const shimmer = 0.078 * sine(2 * phase + 5.5 * t) + 0.062 * sine(4 * phase + 0.14 * sine(13 * t));
      const release = Math.max(0, (u - 0.55) / 0.45);
      const envelope = (1 - Math.exp(-t * 160)) * Math.cos((release * Math.PI) / 2) ** 2;
      v = envelope * ((core + shimmer) * (0.86 + 0.08 * sine(8 * t)) + 0.16 * low);
    }
    samples[i] = Math.tanh(v) * Math.min(1, t * 700, (duration - t) * 95);
  }
  return samples;
}
