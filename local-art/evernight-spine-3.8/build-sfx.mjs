// Deterministic placeholder cues for Evernight's umbrella, jellyfish and skill.
// Usage: node local-art/evernight-spine-3.8/build-sfx.mjs <path-to-ffmpeg>
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ffmpeg = process.argv[2] || 'ffmpeg';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = join(root, 'plugins/hsr-evernight-test/assets/audio/evernight');
const work = mkdtempSync(join(tmpdir(), 'evernight-sfx-'));
const sampleRate = 44100;
mkdirSync(out, { recursive: true });

function wav(name, seconds, sample) {
  const count = Math.ceil(seconds * sampleRate);
  const pcm = Buffer.alloc(count * 2);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const v = Math.max(-1, Math.min(1, sample(t, i)));
    pcm.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  const source = join(work, `${name}.wav`);
  writeFileSync(source, Buffer.concat([header, pcm]));
  const encoded = spawnSync(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      source,
      '-c:a',
      'libvorbis',
      '-qscale:a',
      '4',
      join(out, `${name}.ogg`),
    ],
    { encoding: 'utf8' },
  );
  if (encoded.status !== 0) throw new Error(`ffmpeg failed for ${name}: ${encoded.stderr || encoded.error}`);
}

let seed = 0x1413;
function noise() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 0x80000000 - 1;
}
const tone = (hz, t) => Math.sin(2 * Math.PI * hz * t);

try {
  wav('umbrella-shot', 0.24, (t) => {
    const fade = Math.sin(Math.PI * Math.min(1, t / 0.24)) * Math.exp(-7 * t);
    return fade * (0.38 * tone(520 + 1200 * t, t) + 0.14 * tone(1040 + 700 * t, t) + 0.07 * noise());
  });
  wav('jellyfish-hit', 0.2, (t) => {
    const fade = Math.exp(-18 * t) * Math.min(1, t * 120);
    return fade * (0.4 * tone(620 - 1700 * t, t) + 0.18 * tone(920 - 1900 * t, t) + 0.08 * noise());
  });
  wav('cluster-attack', 0.3, (t) => {
    const fade = Math.exp(-10 * t) * Math.min(1, t * 80);
    return fade * (0.34 * tone(280 + 270 * Math.sin(11 * t), t) + 0.18 * tone(560 - 330 * t, t) + 0.04 * noise());
  });
  wav('jellyfish-shelter', 0.7, (t) => {
    const fade = Math.min(1, t * 18) * Math.exp(-3.8 * t);
    return fade * (0.23 * tone(392, t) + 0.2 * tone(523.25, t) + 0.13 * tone(783.99, t) + 0.05 * tone(1567.98, t));
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}
