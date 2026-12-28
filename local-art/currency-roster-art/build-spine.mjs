// Turn the roster stickers into two-picture Spine models (resting and skill) moved by tween curves (shake, punch, bounce).
// Usage: node local-art/currency-roster-art/build-spine.mjs [spine dir]   (run build-stickers.py first)
// Hit frames equal the borrowed Lappland model, so attack effects keep their timing. The skill clip is longer: the
// placeholder skill is instant, so the clip's length is how long the skill picture shows.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSkel } from '../../tools/assets/skel.mjs';
import { encode41 } from '../hsr-party-spine-4.2/spine42.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SIZE = 330; // longest side in skeleton units, battle rigs stand about 430 tall
const SKILL_SIZE = 400; // the skill picture may be larger (weapons, symbols), up to this
const FPS = 30;
const SKILL_TIME = 2.5;

const round = (v) => Math.round(v * 1e3) / 1e3;
const inOut = (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2);
const outCubic = (u) => 1 - (1 - u) ** 3;
const inCubic = (u) => u ** 3;
const outBack = (u) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;
function outBounce(u) {
  if (u < 1 / 2.75) return 7.5625 * u * u;
  if (u < 2 / 2.75) return 7.5625 * (u - 1.5 / 2.75) ** 2 + 0.75;
  if (u < 2.5 / 2.75) return 7.5625 * (u - 2.25 / 2.75) ** 2 + 0.9375;
  return 7.5625 * (u - 2.625 / 2.75) ** 2 + 0.984375;
}
/** Tween through [time, value, ease] keys. */
const tween = (keys) => (t) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [time, value, ease = inOut] = keys[i];
    const [t0, v0] = keys[i - 1];
    if (t <= time) return v0 + (value - v0) * ease((t - t0) / (time - t0));
  }
  return keys[keys.length - 1][1];
};
/** A shake that starts at `from`, fades out by `to` and is zero outside. */
const shake = (from, to, amplitude, hertz) => (t) =>
  t <= from || t >= to
    ? 0
    : amplitude * (1 - (t - from) / (to - from)) ** 2 * Math.sin(2 * Math.PI * hertz * (t - from));
const add =
  (...parts) =>
  (t) =>
    parts.reduce((sum, f) => sum + f(t), 0);

/** Sample one clip. `squash` above zero is wide and low, the picture keeps its area. Rotation tips backwards. */
function clip(duration, { x = () => 0, y = () => 0, rotate = () => 0, squash = () => 0, size = () => 1 }, hit = null) {
  const times = Array.from({ length: Math.ceil(duration * FPS - 1e-9) }, (_, i) => round(i / FPS));
  times.push(duration);
  const frames = (pick) => times.map((time) => ({ time, ...pick(time) }));
  return {
    bones: {
      body: {
        translate: frames((t) => ({ x: round(x(t)), y: round(y(t)) })),
        rotate: frames((t) => ({ value: round(rotate(t)) })),
        scale: frames((t) => ({ x: round(size(t) * (1 + squash(t))), y: round(size(t) / (1 + squash(t))) })),
      },
    },
    ...(hit == null ? {} : { events: [{ time: hit, name: 'OnAttack' }] }),
  };
}

const wave =
  (period, amplitude, phase = 0) =>
  (t) =>
    amplitude * Math.sin(2 * Math.PI * (t / period + phase));
const idle = () => clip(2, { rotate: wave(2, 2.2), squash: wave(1, 0.022) });
const ANIMATIONS = {
  Idle: idle(),
  // The client keeps a one-shot skill clip from being cut by attacks when the model has this clip. It is also the
  // pose between heals, so it must look like Idle.
  AimRange: idle(),
  Start: clip(0.833, {
    y: tween([
      [0, 320],
      [0.6, 0, outBounce],
    ]),
    rotate: shake(0.22, 0.83, 7, 4),
    squash: add(shake(0.21, 0.7, 0.2, 2.6)),
  }),
  Attack: clip(
    1.333,
    {
      x: add(
        tween([
          [0, 0],
          [0.42, -34],
          [0.6, 84, inCubic],
          [0.72, 70],
          [1.1, 0],
        ]),
        shake(0.6, 1, 15, 11),
      ),
      y: tween([
        [0, 0],
        [0.42, 0],
        [0.51, 26, outCubic],
        [0.6, 0, inCubic],
      ]),
      rotate: add(
        tween([
          [0, 0],
          [0.42, 13],
          [0.6, -20, inCubic],
          [0.75, -14],
          [1.1, 0, outBack],
        ]),
        shake(0.6, 1.1, 8, 9),
      ),
      squash: tween([
        [0, 0],
        [0.42, 0.13],
        [0.55, -0.1],
        [0.62, 0.16],
        [0.85, 0, outBack],
      ]),
    },
    0.6,
  ),
  Skill: clip(
    SKILL_TIME,
    {
      y: tween([
        [0, 0],
        [0.2, 0],
        [0.4, 96, outCubic],
        [0.567, 0, inCubic],
      ]),
      rotate: add(
        tween([
          [0, 0],
          [0.2, 6],
          [0.4, -8],
          [0.567, 0],
        ]),
        shake(0.567, 1.25, 12, 8),
        shake(1.3, 2.3, 7, 3),
      ),
      squash: tween([
        [0, 0],
        [0.2, 0.2],
        [0.36, -0.13],
        [0.52, -0.08],
        [0.6, 0.24],
        [0.9, 0, outBack],
      ]),
      size: tween([
        [0, 1],
        [0.4, 1.12],
        [0.6, 1.16],
        [1.1, 1.08],
        [2.2, 1.08],
        [SKILL_TIME, 1],
      ]),
    },
    0.567,
  ),
};
/** Tip over backwards around the feet, then rest on the ground line in the middle of the tile. */
const die = (w, h) =>
  clip(1, {
    x: tween([
      [0.25, 0],
      [0.65, h * 0.45],
    ]),
    y: tween([
      [0.25, 0],
      [0.65, w * 0.42],
    ]),
    rotate: add(
      shake(0, 0.3, 9, 10),
      tween([
        [0.25, 0],
        [1, 82, outBounce],
      ]),
    ),
  });

/** `rest` and `skill` are [width, height] in texture pixels, at one common scale. */
export function build(rest, skill, name) {
  const k = SIZE / Math.max(...rest);
  const [w, h] = rest.map((v) => round(v * k));
  const [sw, sh] = skill.map((v) => round(v * Math.min(k, SKILL_SIZE / Math.max(...skill))));
  const skillName = `${name}_skill`;
  const animations = Object.fromEntries(
    Object.entries({ ...ANIMATIONS, Die: die(w, h) }).map(([key, value]) => [
      key,
      { ...value, slots: { sticker: { attachment: [{ time: 0, name: key === 'Skill' ? skillName : name }] } } },
    ]),
  );
  return encode41({
    skeleton: { x: -w / 2, y: 0, width: w, height: h },
    bones: [{ name: 'root' }, { name: 'body', parent: 'root' }],
    slots: [{ name: 'sticker', bone: 'body', attachment: name }],
    skins: [
      {
        name: 'default',
        attachments: {
          sticker: {
            [name]: { y: h / 2, width: w, height: h },
            [skillName]: { y: sh / 2, width: sw, height: sh },
          },
        },
      },
    ],
    events: { OnAttack: {} },
    animations,
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2] ?? path.join(ROOT, 'plugins/currency-roster-test/assets/spine'));
  // Characters with a file in stand/ have a real model from build-stand.mjs.
  const standing = new Set(
    readdirSync(path.join(ROOT, 'local-art/currency-roster-art/stand')).map((f) => f.slice(0, 3)),
  );
  const names = readdirSync(dir)
    .filter((name) => !standing.has(name))
    .sort();
  assert.equal(names.length, 12);
  for (const name of names) {
    const atlas = readFileSync(path.join(dir, name, `${name}.atlas`), 'utf8');
    const sizes = [...atlas.matchAll(/^bounds:\d+,\d+,(\d+),(\d+)$/gm)].map((m) => [+m[1], +m[2]]);
    assert.equal(sizes.length, 2, name);
    const bytes = build(...sizes, name);
    const info = parseSkel(bytes, new Set([name, `${name}_skill`]));
    assert.deepEqual(info.missingRegions, []);
    assert.deepEqual(info.hits, { Attack: [0.6], Skill: [0.567] });
    writeFileSync(path.join(dir, name, `${name}.skel`), bytes);
  }
  console.log(`${names.length} sticker models`);
}

export { SKILL_TIME, add, inCubic, outBack, outBounce, outCubic, round, shake, tween, wave };
