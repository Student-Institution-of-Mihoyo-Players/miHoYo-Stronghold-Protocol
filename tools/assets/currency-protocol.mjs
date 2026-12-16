// Package or install the Currency Protocol plugin's Git-ignored runtime icons.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { plainPath } from '../../server/plugins/pack.js';
import { readPluginZip, zipFiles } from '../../server/plugins/zip.js';

const ID = 'currency-protocol';
const PLUGIN = `plugins/${ID}`;
const RELEASE_LOCK = 'tools/assets/currency-protocol-release.json';
const validPin = (pin) => Number.isSafeInteger(pin?.bytes) && pin.bytes > 0 && /^[0-9a-f]{64}$/.test(pin.sha256);
const matches = (data, pin) =>
  data.length === pin.bytes && createHash('sha256').update(data).digest('hex') === pin.sha256;
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function spec(root) {
  const manifest = json(plainPath(root, `${PLUGIN}/plugin.json`));
  const release = json(plainPath(root, RELEASE_LOCK));
  const lock = json(plainPath(root, `${PLUGIN}/plugin.lock.json`));
  const files = new Map(Object.entries(release.files || {}));
  if (
    manifest.version !== release.version ||
    lock.id !== ID ||
    lock.version !== release.version ||
    release.id !== ID ||
    !files.size ||
    [...files].some(([name, pin]) => !name.startsWith('assets/') || !validPin(pin))
  ) {
    throw new Error('Invalid Currency Protocol release lock or plugin version');
  }
  const bytes = [...files.values()].reduce((sum, pin) => sum + pin.bytes, 0);
  return { files, bytes, zipBytes: bytes + 64 * 1024 };
}

function archiveEntries(zip, media) {
  const entries = readPluginZip(zip, { maxBytes: media.zipBytes, maxFiles: media.files.size });
  if (
    entries.length !== media.files.size ||
    entries.some(({ name, data }) => !media.files.has(name) || !matches(data, media.files.get(name)))
  ) {
    throw new Error('The ZIP does not match the Currency Protocol media lock');
  }
  return entries;
}

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = path.join(path.dirname(file), `.currency-protocol-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, data, { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

export function refreshCurrencyProtocolReleaseLock(root) {
  const manifest = json(plainPath(root, `${PLUGIN}/plugin.json`));
  const lock = json(plainPath(root, `${PLUGIN}/plugin.lock.json`));
  if (lock.id !== ID || lock.version !== manifest.version)
    throw new Error('Pack currency-protocol before refreshing its media lock');
  const media = new Set();
  function collect(value) {
    if (typeof value === 'string' && value.startsWith('assets/')) media.add(value);
    else if (value && typeof value === 'object' && !Object.hasOwn(value, 'ref'))
      for (const child of Object.values(value)) collect(child);
  }
  collect(manifest.assets);
  if (!media.size) throw new Error('No local Currency Protocol media is declared in plugin.json');
  const files = Object.fromEntries(Object.entries(lock.files || {}).filter(([name]) => media.has(name)));
  if (Object.keys(files).length !== media.size)
    throw new Error('Pack currency-protocol with all declared media before refreshing its media lock');
  const release = { id: ID, version: lock.version, files };
  writeAtomic(plainPath(root, RELEASE_LOCK), `${JSON.stringify(release, null, 2)}\n`);
  return plainPath(root, RELEASE_LOCK);
}

export function packageCurrencyProtocol(root, output = '') {
  const media = spec(root);
  const entries = [...media.files].map(([name, pin]) => {
    const data = fs.readFileSync(plainPath(root, `${PLUGIN}/${name}`));
    if (!matches(data, pin)) throw new Error(`${name} differs from the Currency Protocol release lock`);
    return { name, data };
  });
  const zip = zipFiles(entries);
  const file = output
    ? path.resolve(output)
    : plainPath(
        root,
        `.cache/plugin-assets/${ID}-${json(plainPath(root, `${PLUGIN}/plugin.json`)).version}-assets.zip`,
      );
  writeAtomic(file, zip);
  return file;
}

export function setupCurrencyProtocol(root, { archive, check = false } = {}) {
  if (!archive) throw new Error('Pass a local media ZIP with --currency-protocol-assets <zip>');
  const media = spec(root);
  if (fs.statSync(archive).size > media.zipBytes)
    throw new Error('Currency Protocol media ZIP is larger than its locked limit');
  const zip = fs.readFileSync(archive);
  const entries = archiveEntries(zip, media);
  const missing = entries.filter(({ name }) => {
    const file = plainPath(root, `${PLUGIN}/${name}`);
    return !fs.existsSync(file) || !matches(fs.readFileSync(file), media.files.get(name));
  });
  if (check) return missing.length ? 'missing' : 'ready';
  for (const { name, data } of missing) writeAtomic(plainPath(root, `${PLUGIN}/${name}`), data);
  return missing.length ? 'installed' : 'ready';
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  try {
    const [command, output] = process.argv.slice(2);
    if (command === '--refresh-release-lock') console.log(refreshCurrencyProtocolReleaseLock(root));
    else if (command === '--install') {
      if (!output) throw new Error('Use --install <media.zip>');
      console.log(setupCurrencyProtocol(root, { archive: path.resolve(output) }));
    } else console.log(packageCurrencyProtocol(root, output ? path.resolve(output) : ''));
  } catch (error) {
    console.error(`Currency Protocol media: ${error.message}`);
    process.exitCode = 1;
  }
}
