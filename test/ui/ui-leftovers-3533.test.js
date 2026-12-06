// test/ui/ui-leftovers-3533.test.js — the §35.18 UI leftovers fixed in 0.3.2 (DESIGN §35.51), pinned in the stylesheets
// and the markup; the browser checks are test/ui/room-fit.e2e.test.js and lobby-hub.e2e.test.js (text-fit) and the
// measurements in §35.51.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const css = (rel) => readFileSync(path.join(ROOT, rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const block = (text, head) => {
  const i = text.indexOf(head);
  assert.ok(i >= 0, head);
  let depth = 0;
  for (let j = text.indexOf('{', i); j < text.length; j++) {
    if (text[j] === '{') depth++;
    else if (text[j] === '}' && --depth === 0) return text.slice(i, j + 1);
  }
  return text.slice(i);
};

test("the 机变 overlay leaves the corner's buttons uncovered: they wrap within its 2.8rem column, a phone's overlay starts past them", () => {
  const panels = css('public/css/screens/game-panels.css');
  assert.match(panels, /\.spov \{\s*position: absolute;\s*inset: 0 0 0 2\.8rem;/);
  assert.match(
    block(panels, '@media (min-width: 768px) {\n  .gm.has-sp .gm__corner'),
    /\.gm\.has-sp \.gm__corner \{\s*flex-wrap: wrap-reverse;\s*align-content: flex-start;\s*max-width: calc\(2\.8rem - 0?\.24rem - 0?\.1rem\);\s*\}/,
  );
  const dev = css('public/css/devices.css');
  // the coarse phone's overlay starts past the corner's wrapped width (measured in the browser: mock.e2e's 「the 机变
  // overlay leaves every corner button clickable」, elementFromPoint at each button's centre, wide windows and a phone)
  assert.match(dev, /\.gm\.has-sp > \.spov \{\s*left: calc\(\s*max\(\s*2\.8rem,/);
  assert.match(dev, /\.gm\.is-collapsed\.has-sp \.gm__corner \{\s*flex-wrap: wrap-reverse;/);
});

test('选择模拟协议 in a portrait window keeps the .5rem the chosen card slides into', () => {
  const lobby = css('public/css/screens/lobby.css');
  assert.match(lobby, /\.proto-list \{[^}]*padding: 0?\.07rem 0?\.06rem 0?\.07rem 0?\.5rem;/);
  assert.match(lobby, /\.pcard\.is-on \{\s*transform: translateX\(-0?\.44rem\);/);
  const portrait = block(lobby, '@media (max-aspect-ratio: 1/1) {');
  assert.doesNotMatch(portrait, /\.proto-list[^{]*\{[^}]*padding-left/);
  assert.match(portrait, /\.proto-foot \{\s*padding-left: 0?\.1rem;\s*\}/);
});

test("short screens: the empty key field takes the placeholder's size; 同盟模拟's line above its entry keeps 「1–4 名博士」", () => {
  const lobby = css('public/css/screens/lobby.css');
  const short = lobby.slice(lobby.indexOf('@media (max-height: 520px) {'));
  const ph = /\.ally-key input::placeholder \{\s*font-size: (clamp\([^;]+\));\s*\}/.exec(short)?.[1];
  assert.ok(ph, "the placeholder's size");
  assert.match(
    short,
    new RegExp(
      `\\.ally-key input:placeholder-shown \\{\\s*font-size: ${ph.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')};\\s*\\}`,
    ),
    'the empty field at the same size',
  );
  assert.match(lobby, /\.hub-entry__short \{\s*display: none;\s*\}/);
  assert.match(short, /\.hub-entry__long \{\s*display: none;\s*\}\s*\.hub-entry__short \{\s*display: inline;\s*\}/);
  const js = readFileSync(path.join(ROOT, 'public/js/screens/lobby.js'), 'utf8');
  assert.match(js, /pointShort: N_\('1–\{n\} 名博士'\)/);
  assert.match(
    js,
    /<span class="hub-entry__long">\$\{t\(card\.points\[0\], card\.pointParams\)\}<\/span\s*><span class="hub-entry__short">\$\{t\(card\.pointShort, card\.pointParams\)\}<\/span>/,
  );
  for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
    const pack = JSON.parse(readFileSync(path.join(ROOT, `public/i18n/${lang}.json`), 'utf8'));
    assert.match(pack['1–{n} 名博士'], /\{n\}/, lang);
  }
});

test('text-fit: ellipsis exceptions stay scoped; only player names may break inside a word', () => {
  const src = readFileSync(path.join(ROOT, 'test/e2e/text-fit.mjs'), 'utf8');
  assert.match(src, /webkitLineClamp/);
  // §35.23.12: callers may allow the compact version pill while checking its accessible name and bounds.
  assert.ok(src.includes("export function textProblems(rootSel, extraEllipsis = '')"));
  assert.match(
    src,
    /if \(!cut\.matches\(`\.seat__name, \.specbar__who, \.room-mode\$\{extraEllipsis \? `, \$\{extraEllipsis\}` : ''\}`\)\)\s+out\.push\(`ellipsis \$\{label\}`\);/,
  );
  assert.match(src, /!breakOk\(p, c\) &&\s*!el\.closest\('\.seat__name'\)/);
});

test('the room: a 确认 that drops a plugin mode says so to the host', () => {
  const js = readFileSync(path.join(ROOT, 'public/js/screens/room.js'), 'utf8');
  assert.match(
    js,
    /if \(!\(await setDifficulty\(d\)\)\) return;\n\s+savePref\('lobby\.difficulty', d\);\n[^\n]*\n\s+if \(pluginMode\) toast\(t\('已退出插件模式「\{name\}」', \{ name: pluginMode \}\), 'info'\);/,
  );
});

test("the other event screens at a big 文字大小: 成就统计's banner, the briefing's header, 已被选择, the top bar's ping, the loadout card view", () => {
  const stats = css('public/css/screens/stats.css');
  assert.match(stats, /\.achv__banner \{[^}]*min-height: 0?\.74rem;/);
  assert.doesNotMatch(stats, /\.achv__banner \{[^}]*[^-]height: 0?\.74rem/);
  assert.match(stats, /\.achv__title \{[^}]*grid-template-areas: ['"]mark en['"] ['"]mark name['"];/);
  assert.doesNotMatch(stats, /margin: 0 0 0 -0?\.9rem/, 'the name no longer slides under the decorative ALLIANCE');
  const brief = css('public/css/screens/briefing.css');
  const briefShort = block(brief, '@media (max-height: 520px) {');
  for (const r of [
    /\.stephead__micro \{\s*display: none;\s*\}/,
    /\.stephead__guide \.btn__label \{\s*display: none;\s*\}/,
  ])
    assert.match(briefShort, r);
  // the review: the bars grow at every height (1024×600 at 特大 too), the micro gives way at 大 / 特大 up to 640 px
  assert.match(brief, /\.brief \.brief-h \{[^}]*height: auto;\s*min-height: 0?\.66rem;/);
  assert.match(
    block(brief, '@media (max-height: 640px) {'),
    /:root\[data-text=['"]xl['"]\] \.stephead__micro \{\s*display: none;\s*\}/,
  );
  assert.match(
    readFileSync(path.join(ROOT, 'public/js/ui/matchEnemies.js'), 'utf8'),
    /<b>\$\{slashBreaks\(name\)\}<\/b>/,
  );
  const draft = block(css('public/css/screens/draft.css'), '@media (max-height: 520px) {');
  assert.match(
    draft,
    /\.dband__taken \{\s*white-space: nowrap;[^}]*font-size: min\(calc\(0?\.21 \* var\(--t\)\), calc\(12px \+ var\(--t-step\) \/ 2\)\);\s*\}/,
  );
  assert.match(draft, /\.dband__name \{[^}]*text-wrap: balance;[^}]*-webkit-line-clamp: 2;/);
  assert.match(draft, /\.draft\.has-status \.stephead__name \{\s*display: none;\s*\}/);
  assert.match(draft, /\.draft-skip \{[^}]*white-space: nowrap;/);
  // the review: Japanese names by the line-breaking rules, Korean names on one line; the header's status wraps beside 2/2
  assert.match(draft, /\.dband__name:lang\(ja\) \{\s*line-break: strict;\s*\}/);
  assert.match(
    draft,
    /\.dband__name:lang\(ko\) \{\s*display: block;\s*white-space: nowrap;\s*overflow: hidden;\s*text-overflow: ellipsis;\s*\}/,
  );
  const draftAll = css('public/css/screens/draft.css');
  assert.match(draftAll, /\.draft \.stephead__right \{\s*flex: 1 1 0;/);
  assert.match(draftAll, /\.draft \.dturn__go b \{\s*white-space: normal;\s*text-wrap: balance;/);
  assert.match(draftAll, /\.draft \.draft-skip \{\s*height: auto;/, 'above the base rule (`.draft`)');
  // §35.56: the step's name gives way by text size (大 / 特大) and on short screens, not by window width; 玩法说明 keeps its box
  assert.doesNotMatch(draftAll, /@media \(max-width: 1440px\)/);
  assert.match(
    draftAll,
    /:root\[data-text=['"]lg['"]\] \.draft\.has-status \.stephead__name,\s*:root\[data-text=['"]xl['"]\] \.draft\.has-status \.stephead__name \{\s*display: none;\s*\}/,
  );
  assert.match(
    block(draftAll, '@media (max-height: 640px) {'),
    /\.draft\.has-status \.stephead__name \{\s*display: none;\s*\}/,
  );
  assert.match(draftAll, /\.draft \.stephead__guide \{\s*flex: none;\s*\}/);
  assert.match(brief, /margin: 0?\.1rem 0?\.5rem max\(1\.6rem, calc\(0?\.76rem \+ 0?\.58 \* var\(--t\)\)\);/);
  assert.match(briefShort, /\.brief \.stephead__name \{\s*min-width: 0;\s*white-space: normal;\s*text-wrap: balance;/);
  const panels = css('public/css/screens/game-panels.css');
  assert.match(
    panels,
    /\.spov \.rt:lang\(ko\),\s*\.spov \.rt-note:lang\(ko\),\s*\.spov \.rt-vup:lang\(ko\) \{\s*word-break: keep-all;\s*overflow-wrap: break-word;\s*\}/,
  );
  assert.match(
    block(panels, '@media (max-height: 520px) {\n  .spov__titles'),
    /\.spov__sub \{\s*grid-row: 3;\s*grid-column: 1 \/ -1;/,
  );
  assert.match(
    readFileSync(path.join(ROOT, 'public/js/screens/bandDraft.js'), 'utf8'),
    /held && 'is-held', head && 'has-status'\)/,
  );
  assert.match(
    css('public/css/screens/game.css'),
    /\.gtop__net \.ping \{\s*height: auto;\s*min-height: 0?\.32rem;\s*padding-top: 1px;\s*padding-bottom: 1px;\s*\}/,
  );
  const lo = css('public/css/screens/loadout.css');
  assert.match(lo, /\.lo-top__note \{\s*margin: 0;\s*max-width: min\(8\.4rem, 100%\);/);
  assert.match(lo, /\.lo-bbar__tiers \{[^}]*padding-top: max\(0?\.24rem, calc\(17px \* var\(--sp-ui, 1\)\)\);\s*\}/);
  assert.match(block(lo, '@media (max-height: 520px) {\n  .lo-deck'), /\.lo-diy__frame \{\s*width: 46%;\s*\}/);
  const lobby = css('public/css/screens/lobby.css');
  assert.match(
    lobby,
    /\.ally-card__bar small \{[^}]*min-width: min\(100%, 10em\);\s*white-space: normal;\s*text-align: right;/,
  );
  assert.match(lobby, /\.ally-card--create \.ally-card__bar \{\s*flex-wrap: wrap;/);
  assert.match(lobby, /\.ally-card__bar small:lang\(ko\) \{\s*word-break: keep-all;/);
});

test("the draft's name cards fall back to the default picture when an outfit's fails, as the seat cards do", () => {
  const js = readFileSync(path.join(ROOT, 'public/js/screens/bandDraft.js'), 'utf8');
  assert.match(js, /const art = seatArtSrc\(arts, badArt\);/);
  // #886: the browser portrait regression checks that this crop keeps eyes through chin visible.
  assert.match(
    css('public/css/screens/draft.css'),
    /\.dorder__art \{[^}]*object-fit: cover;\s*object-position: 50% 40%;/,
  );
});
