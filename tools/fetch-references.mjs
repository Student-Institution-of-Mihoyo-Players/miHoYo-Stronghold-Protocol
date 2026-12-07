#!/usr/bin/env node
// tools/fetch-references.mjs — downloads the Currency Wars (Honkai: Star Rail) screenshots the Astral look is drawn from
// into reference/currency-wars/ (gitignored: (c) HoYoverse, for local comparison only, NEVER committed; docs/UI-STYLE.md §4)
// and writes that folder's README.md, the index of which screen is which. From a clean checkout:
//
//   node tools/fetch-references.mjs            # fetch what is missing, (re)write the index
//   node tools/fetch-references.mjs --force    # fetch everything again
//   node tools/fetch-references.mjs --timeout=30000
//
// Sources: Prydwen's Currency Wars guide (curr_N.webp; there is no curr_6). The HSR fandom wiki's tutorial images
// (Tutorial/Currency_Wars) sit behind a bot check, so they are not fetched here: capture them from a browser into
// reference/currency-wars/wiki/ (the index lists the useful ones). Exit code 1 when any download failed.
import { mkdir, writeFile, access, rename, rm } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'reference', 'currency-wars');
const OUT = join(DIR, 'prydwen');
const FORCE = process.argv.includes('--force');
const TIMEOUT = Number((process.argv.find((a) => a.startsWith('--timeout=')) || '').split('=')[1]) || 20000;

/** Prydwen's screenshots: id → what it shows (the index). */
export const PRYDWEN = {
  1: 'Penacony map: the Currency Wars entrance',
  2: 'the prep board: round timeline, store tray, Purchase Experience card, white Store card, Battle button',
  3: 'the board close up: On-Field / Off-Field areas',
  4: 'the lobby: Zero-Sum Game, Ascension Level, Bond Link, Start "Currency Wars" pill',
  5: 'Strategy list (Hot Strategies / Favorite tabs, rows, View Guides pills)',
  7: 'Character Index card and its skill tooltip (Ultimate / Talent tags)',
  8: 'store cards close up',
  9: 'star-up merges',
  10: 'the store open over the board, the alliances column, the round Refresh',
  11: 'equipment tooltip (Synthesizable Catalog)',
  12: 'equipment synthesis',
  13: 'the prep board with equipment',
  14: 'mode select: Standard / Overclock Gambit, the angled tab, Enter pill',
  15: 'rank difficulty list, Start Match pill',
  16: 'boss and faction reveal (red)',
  17: 'Investment Environment: violet-to-black choice cards, Confirm pill',
  18: 'the prep board (top-right buttons highlighted)',
  19: 'the store open (alliances and cards highlighted)',
  20: 'the sell zones while dragging',
  21: 'battle: the DMG panel, the squad bar',
  22: 'Point Rewards modal',
};
const WIKI = [
  'combat win rules (the round result: gold won, red lost)',
  'bond tiers (bronze / silver / gold diamonds)',
  'the boss callout strip',
  'Standard / Overclock Gambit mode cards',
  'the rank list',
  'Strategy Compendium',
  'Apply Strategy',
  'store cards in cost colours',
  'the HUD at level 9',
  'the node icons',
];

const exists = (p) =>
  access(p).then(
    () => true,
    () => false,
  );
await mkdir(OUT, { recursive: true });
const report = { downloaded: [], cached: [], failed: [] };
for (const id of Object.keys(PRYDWEN).map(Number)) {
  const name = `curr_${id}.webp`;
  const file = join(OUT, name);
  if (!FORCE && (await exists(file))) {
    report.cached.push(name);
    continue;
  }
  const part = `${file}.part`;
  try {
    const res = await fetch(`https://cdn.prydwen.gg/images/honkai-star-rail/generic/${name}`, {
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // written whole, then moved into place: an interrupted download never leaves a broken file that looks cached
    await writeFile(part, Buffer.from(await res.arrayBuffer()));
    await rename(part, file);
    report.downloaded.push(name);
  } catch (e) {
    await rm(part, { force: true });
    report.failed.push(`${name} (${e.name === 'TimeoutError' ? `timed out after ${TIMEOUT} ms` : e.message})`);
  }
}

const readme = `# Currency Wars references (local only — gitignored, never commit or upload)

Screenshots of Honkai: Star Rail's Currency Wars, (c) HoYoverse, kept on this machine to compare the Astral look
against (AGENTS.md "Look like the real Currency Wars"). Written by \`node tools/fetch-references.mjs\`; run it again to
refill this folder from a clean checkout.

## prydwen/ — Prydwen's Currency Wars guide (fetched)

${Object.entries(PRYDWEN)
  .map(([id, what]) => `- curr_${id}.webp — ${what}`)
  .join('\n')}

## wiki/ — the HSR fandom wiki's Tutorial/Currency_Wars (captured from a browser; not fetched)

The wiki's image host answers scripts with a bot check, so these are screenshots taken in a browser of the tutorial
page's images. Useful ones: ${WIKI.join('; ')}.
`;
await writeFile(join(DIR, 'README.md'), readme);

const rel = relative(ROOT, OUT);
console.log(
  `${rel}: ${report.downloaded.length} downloaded, ${report.cached.length} cached, ${report.failed.length} failed`,
);
for (const f of report.failed) console.warn(`  failed: ${f}`);
console.log(`${relative(ROOT, join(DIR, 'README.md'))}: index written`);
if (report.failed.length) process.exitCode = 1;
