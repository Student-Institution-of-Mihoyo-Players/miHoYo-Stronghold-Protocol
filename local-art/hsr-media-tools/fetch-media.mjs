// Fetch official BWIKI splash art, skill icons, and check Fandom/BWIKI 4-language voices.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const CACHE = path.join(ROOT, '.cache/plugin-authoring');
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  Accept: 'application/json, */*',
};

const BWIKI_API = 'https://wiki.biligame.com/sr/api.php';
const FANDOM_API = 'https://honkai-star-rail.fandom.com/api.php';
const FANDOM_WIKI = 'https://honkai-star-rail.fandom.com/wiki/';

const CHARS = [
  {
    pluginId: 'hsr-black-swan',
    bwikiPages: ['黑天鹅'],
    fandomName: 'Black Swan',
    fandomSlug: 'Black_Swan',
    skillHints: ['失坠', '伪神', '终结技', '战技', '1307'],
  },
  {
    pluginId: 'hsr-feixiao',
    bwikiPages: ['飞霄'],
    fandomName: 'Feixiao',
    fandomSlug: 'Feixiao',
    skillHints: ['凿破大荒', '终结技', '战技', '1220'],
  },
  {
    pluginId: 'hsr-castorice',
    bwikiPages: ['遐蝶'],
    fandomName: 'Castorice',
    fandomSlug: 'Castorice',
    skillHints: ['亡喉', '玻吕刻斯', '死龙', '终结技', '战技', '1407'],
  },
  {
    pluginId: 'hsr-ruan-mei',
    bwikiPages: ['阮•梅', '阮·梅', '阮梅'],
    fandomName: 'Ruan Mei',
    fandomSlug: 'Ruan_Mei',
    skillHints: ['摇花缎水', '终结技', '战技', '1303'],
  },
];

const VOICE_SLOTS = [
  ['select', 'select-01.ogg', 'Turn_Begins_01'],
  ['select', 'select-02.ogg', 'Turn_Begins_02'],
  ['place', 'place-01.ogg', 'Return_to_Battle_01'],
  ['place', 'place-02.ogg', 'Technique_01'],
  ['start', 'start.ogg', 'Battle_Begins_-_Weakness_Break_01'],
  ['faceEnemy', 'face-enemy.ogg', 'Battle_Begins_-_Danger_Alert_01'],
  ['attack', 'attack.ogg', 'Basic_ATK_01'],
  ['skill1', 'skill-01.ogg', 'Skill_01'],
  ['skill1', 'skill-02.ogg', 'Skill_02'],
  ['skill1', 'ult-activate.ogg', 'Ultimate_-_Activate_01'],
  ['skill1', 'ult-unleash.ogg', 'Ultimate_-_Unleash_01'],
  ['die', 'die.ogg', 'Downed_01'],
  ['resultThree / resultFour', 'victory.ogg', 'Battle_Won_01'],
];

const LANGS = [
  { code: 'cn', label: 'Chinese (voice)', prefix: 'VO_ZH_' },
  { code: 'en', label: 'English (voiceEn)', prefix: 'VO_' },
  { code: 'jp', label: 'Japanese (voiceJp)', prefix: 'VO_JA_' },
  { code: 'kr', label: 'Korean (voiceKr)', prefix: 'VO_KO_' },
];

async function fetchJson(baseUrl, paramsObj) {
  const url = `${baseUrl}?${new URLSearchParams(paramsObj)}`;
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${baseUrl} HTTP ${res.status}`);
  return res.json();
}

function isValidPng(buf) {
  return buf.length > 16 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
}

function isValidAudio(buf) {
  if (buf.length < 16) return false;
  const ascii4 = buf.subarray(0, 4).toString('ascii');
  if (ascii4 === 'OggS' || ascii4 === 'RIFF' || ascii4.startsWith('ID3')) return true;
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
}

async function queryBwikiPage(pages) {
  for (const title of pages) {
    const parseData = await fetchJson(BWIKI_API, {
      action: 'parse',
      page: title,
      prop: 'wikitext|images',
      format: 'json',
    });
    if (parseData.error) continue;
    const imageTitles = (parseData.parse?.images ?? []).map((img) => `File:${img}`);
    const imageInfos = [];
    for (let i = 0; i < imageTitles.length; i += 40) {
      const chunk = imageTitles.slice(i, i + 40);
      const q = await fetchJson(BWIKI_API, {
        action: 'query',
        titles: chunk.join('|'),
        prop: 'imageinfo',
        iiprop: 'url|size|mime',
        format: 'json',
      });
      for (const page of Object.values(q.query?.pages ?? {})) {
        const info = page.imageinfo?.[0];
        if (info) imageInfos.push({ title: page.title, ...info });
      }
    }
    return { title: parseData.parse?.title ?? title, wikitext: parseData.parse?.wikitext?.['*'] ?? '', imageInfos };
  }
  throw new Error(`BWIKI page not found for ${pages.join('/')}`);
}

async function downloadBinary(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) {
    const err = new Error(`Download HTTP ${res.status} for ${url}`);
    err.status = res.status;
    throw err;
  }
  return Buffer.from(await res.arrayBuffer());
}

function extractBwikiAudioLinks(wikitext) {
  const urls = [];
  const regex = /https?:\/\/patchwiki\.biligame\.com\/images\/sr\/[^\s|}\]"]+\.(?:mp3|ogg|wav)/gi;
  for (const match of wikitext.matchAll(regex)) urls.push(match[0]);
  return [...new Set(urls)];
}

async function fetchCharacterMedia(spec) {
  const outDir = path.join(CACHE, spec.pluginId, 'bwiki');
  fs.mkdirSync(outDir, { recursive: true });
  const page = await queryBwikiPage(spec.bwikiPages);
  const manifest = {
    pageTitle: page.title,
    images: page.imageInfos.map((i) => ({
      title: i.title,
      url: i.url,
      width: i.width,
      height: i.height,
      mime: i.mime,
    })),
    wikitextAudio: extractBwikiAudioLinks(page.wikitext),
  };

  // Pick official transparent splash PNG (prefer exact `<name>立绘.png` over `立绘2`/`立绘3`, strictly image/png).
  const pngs = page.imageInfos.filter((i) => i.mime === 'image/png');
  const exactSplashTitle = `文件:${page.title}立绘.png`;
  const altSplashTitles = spec.bwikiPages.map((n) => `文件:${n}立绘.png`);
  const splashCandidate =
    pngs.find((i) => i.title === exactSplashTitle || altSplashTitles.includes(i.title)) ??
    pngs.find((i) => /立绘\.png$/i.test(i.title) && i.height >= 1000) ??
    pngs.find((i) => i.title.includes('立绘') && i.height >= 1000) ??
    [...pngs].sort((a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0))[0];

  // Collect skill/ult icon candidates (square PNGs sized 64..512 matching skill hints or character/skill names in wikitext).
  const wikitextFiles = [
    ...page.wikitext.matchAll(/(?:终结技|战技|天赋|技能|秘技)[^\n]*(?:文件:|File:)?([^\s|\n\]}]+\.png)/gi),
  ].map((m) => m[1]);
  const skillCandidates = pngs.filter(
    (i) =>
      i.width >= 64 &&
      i.width <= 512 &&
      Math.abs((i.width ?? 0) - (i.height ?? 1)) <= 48 &&
      !/^(?:文件:)?(?:[1-5]星|信用点|攻击|生命|防御|速度|暴击|击破|治疗|能量|物理|火|冰|雷|风|量子|虚数|毁灭|巡猎|智识|同谐|虚无|存护|丰饶|记忆)/i.test(
        i.title,
      ) &&
      (i.title.includes('技能') ||
        i.title.includes('终结技') ||
        i.title.includes('战技') ||
        i.title.includes('天赋') ||
        wikitextFiles.some((w) => i.title.includes(w.replace(/\.png$/i, ''))) ||
        spec.skillHints.some((h) => i.title.includes(h))),
  );

  // Save wikitext metadata for inspecting exact skill descriptions / icons / dragon art.
  fs.writeFileSync(path.join(outDir, 'meta.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(path.join(outDir, 'wikitext.txt'), page.wikitext);

  if (splashCandidate) {
    const buf = await downloadBinary(splashCandidate.url);
    if (!isValidPng(buf)) throw new Error(`Splash is not valid PNG: ${splashCandidate.url}`);
    fs.writeFileSync(path.join(outDir, 'splash.png'), buf);
    console.log(
      `[${spec.pluginId}] splash: ${splashCandidate.title} (${splashCandidate.width}x${splashCandidate.height})`,
    );
  }

  let idx = 0;
  for (const cand of skillCandidates.slice(0, 12)) {
    try {
      const buf = await downloadBinary(cand.url);
      if (isValidPng(buf)) {
        const cleanName = cand.title.replace(/^文件:|^File:/, '').replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]/g, '_');
        fs.writeFileSync(path.join(outDir, `skill-${idx}-${cleanName}`), buf);
        idx++;
      }
    } catch {
      // Ignore individual non-critical icon candidates.
    }
  }
  // Download public BWIKI CN voice mp3/ogg links if present in wikitext.
  let cnAudioOk = 0;
  const cnVoiceDir = path.join(ROOT, 'plugins', spec.pluginId, 'voice', 'raw-bwiki-cn');
  for (const url of manifest.wikitextAudio.slice(0, 40)) {
    try {
      const buf = await downloadBinary(url);
      if (isValidAudio(buf)) {
        fs.mkdirSync(cnVoiceDir, { recursive: true });
        const base = path.basename(new URL(url).pathname);
        fs.writeFileSync(path.join(cnVoiceDir, base), buf);
        cnAudioOk++;
      }
    } catch {
      // Ignore unreachable links.
    }
  }
  console.log(
    `[${spec.pluginId}] saved ${idx} skill/icon candidates, ${cnAudioOk}/${manifest.wikitextAudio.length} wikitext audio`,
  );
  return manifest;
}

let fandomBlocked = false;

async function fetchFandomVoices(spec) {
  const outList = path.join(CACHE, spec.pluginId, 'voice-download-list.md');
  const voiceRoot = path.join(ROOT, 'plugins', spec.pluginId, 'voice');
  const lines = [
    `# ${spec.fandomName} Four-Language Voice Download List`,
    '',
    'If automated downloads from `static.wikia.nocookie.net` are blocked with HTTP 403 / Cloudflare, download the `.ogg` files manually in your browser from the links below:',
    '',
  ];
  let downloaded = 0;

  for (const { code, label, prefix } of LANGS) {
    const titles = VOICE_SLOTS.map(([, , stem]) => `File:${prefix}${spec.fandomSlug}_${stem}.ogg`);
    const data = await fetchJson(FANDOM_API, {
      action: 'query',
      titles: titles.join('|'),
      prop: 'imageinfo',
      iiprop: 'url|size|mime',
      format: 'json',
    });
    const byTitle = new Map();
    for (const p of Object.values(data.query?.pages ?? {})) {
      const info = p.imageinfo?.[0];
      if (p.title && info) byTitle.set(p.title.replace(/ /g, '_'), info);
    }

    lines.push(
      `## ${label}`,
      '',
      '| Slot | Target Path | Original Filename | Fandom File Page | Direct Audio URL |',
      '| --- | --- | --- | --- | --- |',
    );
    for (const [slot, targetName, stem] of VOICE_SLOTS) {
      const orig = `${prefix}${spec.fandomSlug}_${stem}.ogg`;
      const title = `File:${orig}`;
      const info = byTitle.get(title);
      const pageUrl = `${FANDOM_WIKI}${encodeURIComponent(title).replace(/%3A/g, ':')}`;
      const directUrl = info?.url ?? '';
      lines.push(
        `| \`${slot}\` | \`plugins/${spec.pluginId}/voice/${code}/${targetName}\` | \`${orig}\` | [File page](${pageUrl}) | ${directUrl ? `[OGG](${directUrl})` : 'N/A'} |`,
      );
      if (directUrl && !fandomBlocked) {
        try {
          const buf = await downloadBinary(directUrl);
          if (isValidAudio(buf)) {
            const destDir = path.join(voiceRoot, code);
            fs.mkdirSync(destDir, { recursive: true });
            fs.writeFileSync(path.join(destDir, targetName), buf);
            downloaded++;
          }
        } catch (err) {
          if (err.status === 403 || err.status === 429 || err.status === 503) {
            fandomBlocked = true;
            console.log(
              `[${spec.pluginId}] Fandom CDN blocked automated download (${err.status}); writing download tables.`,
            );
          }
        }
      }
    }
    lines.push('');
  }
  fs.writeFileSync(outList, `${lines.join('\n')}\n`);
  console.log(`[${spec.pluginId}] Fandom voices: downloaded ${downloaded}, list at ${outList}`);
}

for (const spec of CHARS) {
  await fetchCharacterMedia(spec);
  await fetchFandomVoices(spec);
}
