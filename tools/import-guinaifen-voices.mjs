// Import user-provided CN, JP or EN clips. Run from a source checkout with Node.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packPlugin } from '../server/plugins/pack.js';

const dir = fileURLToPath(new URL('../plugins/hsr-guinaifen/', import.meta.url));
const input = process.argv[2];
if (!input) throw Error('Usage: node tools/import-guinaifen-voices.mjs <folder> [cn|jp|en]');
const lang = process.argv[3] ?? 'cn';
const banks = new Map([
  ['cn', ['voice', 'ZH_']],
  ['jp', ['voiceJp', 'JA_']],
  ['en', ['voiceEn', '']],
]);
if (!banks.has(lang)) throw Error('Expected cn, jp or en');
const [tree, prefix] = banks.get(lang);
const names = fs
  .readdirSync(input, { withFileTypes: true })
  .filter((d) => d.isFile() && /\.(mp3|ogg)$/i.test(d.name))
  .map((d) => d.name);
const key = (s) =>
  s
    .normalize('NFKC')
    .replace(/[\p{P}\p{S}\s]/gu, '')
    .toLowerCase();
const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
const { slots, clipNames } = JSON.parse(read('voice-catalog.json'));
const manifest = read('plugin.json');
const lock = read('plugin.lock.json');
const plugin = JSON.parse(manifest);
const { charId } = JSON.parse(read('data/operator.json'));
const bank = {};
const pending = new Map();
const issues = [];
for (const [slot, entries] of Object.entries(slots)) {
  bank[slot] = [];
  for (const [id, line] of Object.entries(entries)) {
    const expected = [id, 'VO_' + prefix + 'Guinaifen_' + clipNames[id]];
    if (lang === 'cn') expected.push(line);
    const aliases = expected.map(key);
    const files = names.filter((f) => aliases.includes(key(path.parse(f).name)));
    if (files.length !== 1) {
      issues.push(id + ' (' + line + '): ' + files.length + ' matches');
      continue;
    }
    const file = files[0];
    const bytes = fs.readFileSync(path.join(input, file));
    const ext = path.extname(file).toLowerCase();
    const header = bytes.toString('ascii', 0, 4);
    if (
      !(ext === '.ogg' ? header === 'OggS' : header.startsWith('ID3') || (bytes[0] === 255 && (bytes[1] & 224) === 224))
    ) {
      issues.push('Invalid audio header: ' + file);
      continue;
    }
    const rel = 'voice/' + lang + '/' + id + ext;
    const dest = path.join(dir, rel);
    if (fs.existsSync(dest)) {
      if (!fs.readFileSync(dest).equals(bytes)) issues.push('Refusing to overwrite ' + rel);
    } else pending.set(dest, bytes);
    bank[slot].push(rel);
  }
}
if (issues.length) throw Error(issues.join('\n'));
bank.resultFour = bank.resultThree;
plugin.assets.audio ??= {};
plugin.assets.audio[tree] ??= {};
plugin.assets.audio[tree][charId] = bank;
const created = [];
try {
  fs.mkdirSync(path.join(dir, 'voice', lang), { recursive: true });
  for (const [file, bytes] of pending) {
    fs.writeFileSync(file, bytes, { flag: 'wx' });
    created.push(file);
  }
  fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify(plugin, null, 2) + '\n');
  const result = packPlugin(dir);
  if (!result.wrote || result.check?.problems?.length)
    throw Error(JSON.stringify(result.check?.problems ?? result.build.problems));
  console.log(lang + ' voice bank installed for ' + charId);
} catch (error) {
  fs.writeFileSync(path.join(dir, 'plugin.json'), manifest);
  fs.writeFileSync(path.join(dir, 'plugin.lock.json'), lock);
  for (const file of created) fs.unlinkSync(file);
  throw error;
}
