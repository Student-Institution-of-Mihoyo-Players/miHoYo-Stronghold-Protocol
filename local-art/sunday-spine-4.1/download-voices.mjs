// Manage Sunday's four-language combat voice banks from Honkai: Star Rail Fandom Wiki.
// Usage:
//   node local-art/sunday-spine-4.1/download-voices.mjs --list [out.md]   # Resolve Fandom File & audio URLs via API
//   node local-art/sunday-spine-4.1/download-voices.mjs --from <dir>      # Import manually downloaded VO_*Sunday*.ogg files
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const REPO = new URL('../../', import.meta.url);
const VOICE_ROOT = path.resolve(REPO.pathname, 'plugins/hsr-sunday/voice');
const DEFAULT_LIST = path.resolve(REPO.pathname, '.cache/plugin-authoring/hsr-sunday/voice-download-list.md');
const API = 'https://honkai-star-rail.fandom.com/api.php';
const WIKI_FILE = 'https://honkai-star-rail.fandom.com/wiki/';
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
};

const LANGS = [
  { code: 'cn', label: 'Chinese (voice)', prefix: 'VO_ZH_' },
  { code: 'en', label: 'English (voiceEn)', prefix: 'VO_' },
  { code: 'jp', label: 'Japanese (voiceJp)', prefix: 'VO_JA_' },
  { code: 'kr', label: 'Korean (voiceKr)', prefix: 'VO_KO_' },
];

const CLIPS = [
  ['select', 'select-01.ogg', 'Sunday_Turn_Begins_01'],
  ['select', 'select-02.ogg', 'Sunday_Turn_Begins_02'],
  ['place', 'place-01.ogg', 'Sunday_Return_to_Battle_01'],
  ['place', 'place-02.ogg', 'Sunday_Technique_01'],
  ['start', 'start.ogg', 'Sunday_Battle_Begins_-_Weakness_Break_01'],
  ['faceEnemy', 'face-enemy.ogg', 'Sunday_Battle_Begins_-_Danger_Alert_01'],
  ['attack', 'attack.ogg', 'Sunday_Basic_ATK_01'],
  ['skill1', 'skill-01.ogg', 'Sunday_Skill_01'],
  ['skill1', 'skill-02.ogg', 'Sunday_Skill_02'],
  ['skill1', 'ult-activate.ogg', 'Sunday_Ultimate_-_Activate_01'],
  ['skill1', 'ult-unleash.ogg', 'Sunday_Ultimate_-_Unleash_01'],
  ['die', 'die.ogg', 'Sunday_Downed_01'],
  ['resultThree / resultFour', 'victory.ogg', 'Sunday_Battle_Won_01'],
];

async function resolveBatch(titles) {
  const params = new URLSearchParams({
    action: 'query',
    titles: titles.join('|'),
    prop: 'imageinfo',
    iiprop: 'url|size|mime',
    format: 'json',
  });
  const res = await fetch(`${API}?${params}`, { headers: HEADERS });
  if (!res.ok) throw new Error(`Fandom API HTTP ${res.status}`);
  const data = await res.json();
  const byTitle = new Map();
  for (const page of Object.values(data.query?.pages ?? {})) {
    const info = page.imageinfo?.[0];
    if (page.title && info) byTitle.set(page.title.replace(/ /g, '_'), info);
  }
  return byTitle;
}

function collectOggFiles(dir, map = new Map()) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectOggFiles(full, map);
    else if (entry.isFile() && /\.ogg$/i.test(entry.name)) {
      map.set(entry.name.replace(/ /g, '_'), full);
    }
  }
  return map;
}

const mode = process.argv[2] ?? '--list';

if (mode === '--from') {
  const srcDir = process.argv[3];
  if (!srcDir || !existsSync(srcDir)) throw new Error('Usage: --from <downloaded-voices-dir>');
  const available = collectOggFiles(path.resolve(srcDir));
  let copied = 0;
  let missing = 0;
  for (const { code, prefix } of LANGS) {
    const destDir = path.join(VOICE_ROOT, code);
    mkdirSync(destDir, { recursive: true });
    for (const [, targetName, stem] of CLIPS) {
      const expected = `${prefix}${stem}.ogg`;
      const found = available.get(expected) ?? available.get(targetName);
      if (!found) {
        missing++;
        continue;
      }
      const head = readFileSync(found).subarray(0, 4).toString('ascii');
      if (head !== 'OggS') throw new Error(`Not a valid OGG file: ${found}`);
      copyFileSync(found, path.join(destDir, targetName));
      copied++;
    }
  }
  console.log(`Imported ${copied} OGG voice clip(s) into plugins/hsr-sunday/voice/ (${missing} still missing).`);
} else if (mode === '--list') {
  const outPath = process.argv[3] ? path.resolve(process.argv[3]) : DEFAULT_LIST;
  mkdirSync(path.dirname(outPath), { recursive: true });
  const lines = [
    '# Sunday (星期日) Four-Language Voice Download List',
    '',
    'Fandom CDN (`static.wikia.nocookie.net`) blocks automated downloads with HTTP 403.',
    'Download the `.ogg` files manually in your browser from the Fandom file pages below, save them into one folder (keeping their original `VO_*.ogg` filenames), then run:',
    '',
    '```bash',
    'node local-art/sunday-spine-4.1/download-voices.mjs --from <downloaded-folder>',
    '```',
    '',
  ];
  for (const { code, label, prefix } of LANGS) {
    const titles = CLIPS.map(([, , stem]) => `File:${prefix}${stem}.ogg`);
    const resolved = await resolveBatch(titles);
    lines.push(
      `## ${label}`,
      '',
      '| Slot | Target Path | Original Filename | Fandom File Page | Direct Audio URL |',
      '| --- | --- | --- | --- | --- |',
    );
    for (const [slot, targetName, stem] of CLIPS) {
      const title = `File:${prefix}${stem}.ogg`;
      const info = resolved.get(title);
      const pageUrl = `${WIKI_FILE}${encodeURIComponent(title).replace(/%3A/g, ':')}`;
      const directUrl = info?.url ?? '';
      lines.push(
        `| \`${slot}\` | \`plugins/hsr-sunday/voice/${code}/${targetName}\` | \`${prefix}${stem}.ogg\` | [File page](${pageUrl}) | ${directUrl ? `[OGG](${directUrl})` : 'N/A'} |`,
      );
    }
    lines.push('');
  }
  writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
  console.log(`Wrote 4-language voice download list (${LANGS.length * CLIPS.length} entries) to ${outPath}`);
} else {
  throw new Error('Unknown mode. Use --list or --from <dir>.');
}
