// Run from the checkout under test. No network, source discovery or writes.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';

export const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\0').filter(Boolean);
const media = /^(assets|fx|voice)\//;
const shared = 'currency-protocol';
const roster = 'currency-roster-test';
const slots = ['select', 'place', 'start', 'faceEnemy', 'attack', 'skill1', 'die', 'resultThree', 'resultFour'];

export function manifest(id) {
  if (!/^[a-z0-9][a-z0-9-]{1,31}$/.test(id)) throw Error('Invalid plugin id: ' + id);
  const m = json('plugins/' + id + '/plugin.json');
  if (m.id != null && m.id !== id) throw Error('Manifest ID mismatch: ' + id);
  return m;
}

function inspect(id, files) {
  const m = manifest(id);
  const dir = 'plugins/' + id + '/';
  const lock = existsSync(dir + 'plugin.lock.json') ? json(dir + 'plugin.lock.json') : {};
  const stale = [];
  const absent = [];
  const pins = lock.files ?? {};
  if (lock.id !== id || lock.version !== m.version) stale.push('plugin.lock.json');
  for (const [name, pin] of Object.entries(pins)) {
    if (!existsSync(dir + name)) {
      (media.test(name) ? absent : stale).push(name);
    } else if (
      createHash('sha256')
        .update(readFileSync(dir + name))
        .digest('hex') !== pin.sha256
    )
      stale.push(name);
  }
  for (const path of files) {
    const name = path.slice(dir.length);
    if (name !== 'plugin.lock.json' && !pins[name] && existsSync(path)) stale.push(name);
  }
  if (id === shared) {
    const file = 'tools/assets/currency-protocol-release.json';
    const release = existsSync(file) ? json(file) : null;
    // Silver Rail audio is nested under audio.sfx.battle. Match the release packer's traversal.
    const names = [];
    function collect(value) {
      if (typeof value === 'string' && value.startsWith('assets/')) names.push(value);
      else if (value && typeof value === 'object' && !Object.hasOwn(value, 'ref'))
        for (const child of Object.values(value)) collect(child);
    }
    collect(m.assets);
    const releaseFiles = Object.fromEntries(names.map((name) => [name, pins[name]]));
    if (release?.version !== m.version || release?.id !== id || !isDeepStrictEqual(release.files, releaseFiles))
      stale.push(file);
  }
  const art = {};
  for (const file of id.startsWith('hsr-') ? (m.operators ?? []) : []) {
    for (const op of [json(dir + file)].flat()) {
      const key = op.art?.assets?.voice ?? op.charId;
      const chars = m.assets?.chars?.[op.charId] ?? {};
      const images = {};
      for (const field of ['avatar', 'portrait', 'illust', 'spine']) {
        const val = chars[field];
        images[field] = val?.ref ? 'reference' : val ? 'declared' : op.art?.ref ? 'base fallback' : 'missing';
      }
      const missingVoiceSlots = {};
      for (const bank of ['voice', 'voiceEn', 'voiceJp', 'voiceKr']) {
        const lines = m.assets?.audio?.[bank]?.[key];
        missingVoiceSlots[bank] = slots.filter((slot) => ![lines?.[slot]].flat().some(Boolean));
      }
      art[op.charId] = { images, missingVoiceSlots };
    }
  }
  const companions = Object.keys(m.assets?.tokens ?? {});
  const effects = Object.keys(m.assets?.fx?.flipbooks ?? {});
  return {
    id,
    version: m.version,
    requires: m.requires,
    stale,
    absent,
    companions,
    effects,
    mediaFiles: Object.keys(pins).filter((p) => media.test(p)).length,
    art,
  };
}

export function impact(ids, base = 'HEAD') {
  if (!ids.length) throw Error('Pass one or more plugin IDs');
  const ref = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', base + '^{commit}'], {
    encoding: 'utf8',
  }).trim();
  const changed = [
    ...git('diff', '--name-only', '--no-renames', '-z', ref, '--'),
    ...git('ls-files', '--others', '--exclude-standard', '-z'),
  ];
  const available = readdirSync('plugins').filter(
    (id) => /^(hsr-|currency-)/.test(id) && existsSync('plugins/' + id + '/plugin.json'),
  );
  const edited = (id) => changed.some((f) => f.startsWith('plugins/' + id + '/'));
  const selected = new Set(ids);
  const checkRoster =
    ids.includes(shared) ||
    ids.includes(roster) ||
    edited(shared) ||
    edited(roster) ||
    changed.some((f) =>
      ['tools/build-currency-roster-test.mjs', 'tools/assets/currency-protocol-release.json'].includes(f),
    );
  if (checkRoster) {
    selected.add(shared);
    selected.add(roster);
  }
  for (const id of ids) if (manifest(id).requires?.[shared]) selected.add(shared);
  const plugins = [...selected].map((id) =>
    inspect(id, git('ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', 'plugins/' + id + '/')),
  );
  // Literal calls are leads for review. Dynamic dispatch and imported constants need inspection.
  const events = new Map();
  for (const id of available) {
    const dir = 'plugins/' + id + '/sim';
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir, { recursive: true })) {
      if (!/\.m?js$/.test(name)) continue;
      const src = readFileSync(dir + '/' + name, 'utf8');
      const aliases = new Map(
        [...src.matchAll(/const\s+(\w+)\s*=\s*['"](hsr:[^'"]+)['"]/g)].map(([, key, value]) => [key, value]),
      );
      for (const [, method, literal, key] of src.matchAll(/\.(emit|on)\s*\(\s*(?:['"](hsr:[^'"]+)['"]|(\w+))/g)) {
        const event = literal ?? aliases.get(key);
        if (!event) continue;
        if (!events.has(event)) events.set(event, { emit: [], on: [] });
        const list = events.get(event)[method];
        if (!list.includes(id)) list.push(id);
      }
    }
  }
  const related = [...events].filter(([, v]) => [...v.emit, ...v.on].some((id) => selected.has(id)));
  const suiteIds = new Set([...selected, ...related.flatMap(([, v]) => [...v.emit, ...v.on])]);
  const covered = new Set();
  const tests = readdirSync('test/plugins')
    .filter((f) => f.endsWith('.test.js'))
    .filter((f) => {
      const source = readFileSync('test/plugins/' + f, 'utf8');
      const hits = [...suiteIds].filter(
        (id) =>
          id !== shared &&
          (f === id.replace(/^hsr-/, '') + '.test.js' ||
            source.includes("'" + id + "'") ||
            source.includes('"' + id + '"')),
      );
      for (const id of hits) covered.add(id);
      return hits.length;
    })
    .map((f) => 'test/plugins/' + f);
  return {
    base: ref,
    plugins,
    otherEditedPlugins: available.filter((id) => edited(id) && !selected.has(id)),
    checkRoster,
    unmatched: ids.filter((id) => id.startsWith('hsr-') && !covered.has(id)),
    events: Object.fromEntries(related),
    tests,
    simChanged: changed.some((f) => f.startsWith('server/sim/')),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values, positionals } = parseArgs({ options: { base: { type: 'string' } }, allowPositionals: true });
  const report = impact(positionals, values.base);
  console.log(JSON.stringify(report, null, 2));
  if (report.plugins.some((p) => p.stale.length)) process.exitCode = 1;
}
