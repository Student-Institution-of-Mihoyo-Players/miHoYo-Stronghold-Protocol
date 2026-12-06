// The release lock pins the attachment independently of any locally customized plugin lock.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fetchHttps } from '../../server/plugins/install.js';
import { plainPath } from '../../server/plugins/pack.js';
import { readPluginZip, zipFiles } from '../../server/plugins/zip.js';
import { isPackPath } from '../../shared/plugins/manifest.js';

const ID = 'hsr-march-test';
const REPO = 'https://github.com/Student-Institution-of-Mihoyo-Players/Mihoyo-Stronghold-Protocol';
export const MARCH7_LOCK = `plugins/${ID}/plugin.lock.json`;
export const MARCH7_RELEASE_LOCK = 'tools/assets/march7-release.json';

const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const matches = (data, pin) =>
  data.length === pin.bytes && createHash('sha256').update(data).digest('hex') === pin.sha256;
const mediaPath = (name) => /^(assets|fx|voice)\//.test(name);
const validPin = (pin) => Number.isSafeInteger(pin?.bytes) && pin.bytes > 0 && /^[0-9a-f]{64}$/.test(pin.sha256);
const validVersion = (version) => typeof version === 'string' && /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version);

function assetSpec(root) {
  const dir = plainPath(root, `plugins/${ID}`);
  const lock = json(path.join(root, MARCH7_RELEASE_LOCK));
  const { version } = json(path.join(root, 'package.json'));
  if (lock.id !== ID || !validVersion(lock.version) || !validVersion(version))
    throw new Error('Invalid March 7th release version');
  const files = new Map(Object.entries(lock.files));
  if (!files.size || [...files].some(([name, pin]) => !mediaPath(name) || !isPackPath(name) || !validPin(pin))) {
    throw new Error('Invalid March 7th release lock');
  }
  const name = `${ID}-${lock.version}-assets.zip`;
  const tag = `v${version.replace(/-dev$/, '')}`;
  const bytes = [...files.values()].reduce((sum, pin) => sum + pin.bytes, 0);
  // ZIP headers and filenames fit in this allowance for the locked set.
  const zipBytes = bytes + 64 * 1024;
  return {
    dir,
    files,
    bytes,
    zipBytes,
    name,
    version: lock.version,
    url: `${REPO}/releases/download/${tag}/${name}`,
    cache: path.join(root, '.cache', 'plugin-assets', name),
  };
}

function readBounded(file, maxBytes) {
  const st = fs.statSync(file);
  if (!st.isFile() || st.size > maxBytes) throw new Error(`Invalid asset file: ${path.basename(file)}`);
  return fs.readFileSync(file);
}

function readArchive(zip, spec) {
  const entries = readPluginZip(zip, { maxBytes: spec.bytes, maxFiles: spec.files.size });
  if (
    entries.length !== spec.files.size ||
    entries.some(({ name, data }) => !spec.files.has(name) || !matches(data, spec.files.get(name)))
  ) {
    throw new Error(`${spec.name} does not match the March 7th release lock`);
  }
  return entries;
}

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = path.join(path.dirname(file), `.march7-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, data, { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function missingAssets(spec, localFiles) {
  return [...spec.files]
    .filter(([name, pin]) => {
      const file = plainPath(spec.dir, name);
      const st = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!st) return true;
      if (!st.isFile()) throw new Error(`${name} is not a regular file`);
      const localPin = localFiles[name];
      if (st.size !== pin.bytes && (!validPin(localPin) || st.size !== localPin.bytes)) return true;
      const data = fs.readFileSync(file);
      return !matches(data, pin) && (!validPin(localPin) || !matches(data, localPin));
    })
    .map(([name]) => name);
}

export async function setupMarch7(root, { archive = '', check = false, download = fetchHttps } = {}) {
  const spec = assetSpec(root);
  const localLock = plainPath(spec.dir, 'plugin.lock.json');
  const localFiles = () => {
    if (!fs.existsSync(localLock)) return {};
    const lock = json(localLock);
    return lock.id === ID ? (lock.files ?? {}) : {};
  };
  if (check || !archive) {
    const missing = missingAssets(spec, localFiles());
    if (!missing.length) return 'ready';
    if (check) return 'missing';
  }

  let entries;
  if (archive) {
    entries = readArchive(readBounded(archive, spec.zipBytes), spec);
  } else {
    try {
      entries = readArchive(readBounded(spec.cache, spec.zipBytes), spec);
    } catch {
      const zip = await download(spec.url, { maxBytes: spec.zipBytes });
      entries = readArchive(zip, spec);
      writeAtomic(spec.cache, zip);
    }
  }

  // Validate the whole archive before any plugin write. Recheck the installed files after a download.
  const missing = new Set(missingAssets(spec, localFiles()));
  for (const { name, data } of entries) {
    if (missing.has(name)) writeAtomic(plainPath(spec.dir, name), data);
  }
  return missing.size ? 'installed' : 'ready';
}

export function packageMarch7(root, outputDir = '', { force = false } = {}) {
  const spec = assetSpec(root);
  if (json(plainPath(spec.dir, 'plugin.json')).version !== spec.version) {
    throw new Error(
      'March 7th plugin version differs from the release lock. Refresh the release lock before packaging.',
    );
  }
  const file = outputDir ? path.resolve(outputDir, spec.name) : spec.cache;
  if (file !== spec.cache && fs.existsSync(file)) {
    try {
      readArchive(readBounded(file, spec.zipBytes), spec);
      return file;
    } catch (error) {
      if (!force)
        throw new Error(`Existing attachment does not match the March 7th release lock: ${file}`, { cause: error });
    }
  }
  let zip;
  try {
    const cached = readBounded(spec.cache, spec.zipBytes);
    readArchive(cached, spec);
    if (file === spec.cache) return file;
    zip = cached;
  } catch {
    const entries = [...spec.files].map(([name, pin]) => {
      const data = readBounded(plainPath(spec.dir, name), pin.bytes);
      if (!matches(data, pin)) throw new Error(`${name} does not match the March 7th release lock`);
      return { name, data };
    });
    zip = zipFiles(entries);
    readArchive(zip, spec);
  }
  writeAtomic(file, zip);
  return file;
}

function refreshReleaseLock(root) {
  const lock = json(plainPath(root, MARCH7_LOCK));
  const files = Object.fromEntries(Object.entries(lock.files).filter(([name]) => mediaPath(name)));
  const release = { id: lock.id, version: lock.version, files };
  const file = path.join(root, MARCH7_RELEASE_LOCK);
  writeAtomic(file, `${JSON.stringify(release, null, 2)}\n`);
  return file;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  try {
    console.log(
      process.argv[2] === '--refresh-release-lock' ? refreshReleaseLock(root) : packageMarch7(root, process.argv[2]),
    );
  } catch (error) {
    console.error(`March 7th assets: ${error.message}`);
    process.exitCode = 1;
  }
}
