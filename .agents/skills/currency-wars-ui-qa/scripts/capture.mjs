#!/usr/bin/env node
// .agents/skills/currency-wars-ui-qa/scripts/capture.mjs
// Reusable visual QA capture harness for MiHoYo-Stronghold-Protocol's Currency Wars / Astral Terminal UI.
// Reuses the repository's puppeteer-core and server/index.js with zero extra dependencies:
// - Optional paired Before (<git-ref>, e.g. origin/main) vs After capture via temporary detached worktree + symlinks
// - Muted headless Chrome (--mute-audio + muted setting) with guaranteed teardown on exit/SIGINT/SIGTERM
// - Supports Astral, Classic (preset:classic), and Official (data-sp-official) looks, locales, text sizes, viewports
// - Optional 404 /assets/ fallback simulation (--no-assets), overflow detection (--check-overflow), and
//   Official-vs-Astral layout box drift checks (--check-boxes)
// - Writes gitignored PNGs, manifest.json, and a PR-ready summary.md under .work/ui-qa/<timestamp>/

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION } from '../../../../shared/constants.js';
import { CLASSIC_ID } from '../../../../shared/uiThemePresets.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
export const WORKTREE_SYMLINKS = [
  'node_modules',
  'public/vendor',
  'public/assets',
  'public/fonts',
  '.cache',
  'data/local-assets.json',
];

const VALID_THEMES = new Set(['astral', 'classic', 'official']);
const VALID_TEXT_SIZES = new Set(['sm', 'md', 'lg', 'xl']);
const VALID_RENDERS = new Set(['engine', 'fallback']);

export const BUILTIN_SCREENS = Object.freeze({
  uikit: { kind: 'dev', path: '/dev/uikit.html', wait: '.kit-head', fullPageDefault: true },
  prep: { kind: 'mock', path: '/dev/game-mock.html?shot=1&phase=PREP', wait: '.shopbar' },
  'prep-reg': { kind: 'mock', path: '/dev/game-mock.html?shot=1&phase=PREP&version=regulation', wait: '.shopbar' },
  'prep-shop': { kind: 'mock', path: '/dev/game-mock.html?shot=1&phase=PREP&variant=shop', wait: '.shopbar' },
  'prep-detail': { kind: 'mock', path: '/dev/game-mock.html?shot=1&phase=PREP&variant=detail', wait: '.shopbar' },
  'prep-bond': { kind: 'mock', path: '/dev/game-mock.html?shot=1&phase=PREP&variant=bond', wait: '.shopbar' },
  'prep-drawer': { kind: 'mock', path: '/dev/game-mock.html?shot=1&phase=PREP&variant=drawer', wait: '.shopbar' },
  'info-check': {
    kind: 'mock',
    path: '/dev/game-mock.html?shot=1&phase=INFO_CHECK&version=regulation',
    wait: '#app > *',
  },
  'band-draft': { kind: 'mock', path: '/dev/game-mock.html?shot=1&phase=BAND_DRAFT', wait: '#app > *' },
  'sp-draft': { kind: 'mock', path: '/dev/game-mock.html?shot=1&phase=SP_DRAFT', wait: '#app > *' },
  combat: { kind: 'mock', path: '/dev/game-mock.html?shot=1&phase=COMBAT', wait: '#app > *' },
  settle: { kind: 'mock', path: '/dev/game-mock.html?shot=1&phase=SETTLE', wait: '#app > *' },
  'result-intro': {
    kind: 'mock',
    path: '/dev/game-mock.html?shot=1&phase=RESULT',
    wait: '[data-testid="settle-intro"]',
  },
  result: {
    kind: 'mock',
    path: '/dev/game-mock.html?shot=1&phase=RESULT',
    steps: [
      {
        waitBefore: '[data-testid="settle-intro"]',
        click: '[data-testid="settle-intro"]',
        wait: '[data-testid="settle-self"]',
      },
    ],
    wait: '[data-testid="settle-self"]',
  },
  'result-team': {
    kind: 'mock',
    path: '/dev/game-mock.html?shot=1&phase=RESULT',
    steps: [
      {
        waitBefore: '[data-testid="settle-intro"]',
        click: '[data-testid="settle-intro"]',
        wait: '[data-testid="settle-self"]',
      },
      { click: '.settle__next', wait: '[data-testid="settle-team"]' },
    ],
    wait: '[data-testid="settle-team"]',
  },
  'result-detail': {
    kind: 'mock',
    path: '/dev/game-mock.html?shot=1&phase=RESULT',
    steps: [
      {
        waitBefore: '[data-testid="settle-intro"]',
        click: '[data-testid="settle-intro"]',
        wait: '[data-testid="settle-self"]',
      },
      { click: '.settle__next', wait: '[data-testid="settle-team"]' },
      { click: '.steam__detail', wait: '.result' },
    ],
    wait: '.result',
  },
  'result-defeat': {
    kind: 'mock',
    path: '/dev/game-mock.html?shot=1&phase=RESULT&variant=defeat',
    steps: [
      {
        waitBefore: '[data-testid="settle-intro"]',
        click: '[data-testid="settle-intro"]',
        wait: '[data-testid="settle-self"]',
      },
    ],
    wait: '[data-testid="settle-self"]',
  },
  title: { kind: 'app', enterLobby: false, wait: '.title-login input' },
  lobby: { kind: 'app', enterLobby: true, wait: '.lobby-hub' },
  settings: { kind: 'app', enterLobby: true, click: '[data-testid=settings-btn]', wait: '.modal__box.setdlg' },
  version: { kind: 'app', enterLobby: true, click: '[data-testid=version-switch]', wait: '.modal__box.verpick' },
  media: { kind: 'app', enterLobby: true, click: '[data-testid=lobby-media]', wait: '.modal__box.lmedia' },
  achievements: {
    kind: 'app',
    enterLobby: true,
    seedStats: true,
    clickVisible: '.hub-ach, .hub-plate--ach',
    wait: '.modal__box.achv',
  },
  guide: { kind: 'app', enterLobby: true, click: '.guide-btn', wait: '.guide__box' },
  sweep: { kind: 'app', enterLobby: true, click: '.lobby-sweep', wait: '.modal__box.sw' },
  solo: { kind: 'app', enterLobby: true, click: '.hub-entry--solo', wait: '.modal__box.proto' },
  team: { kind: 'app', enterLobby: true, click: '.hub-entry--coop', wait: '.modal__box.ally' },
  loadout: { kind: 'app', enterLobby: true, click: '[data-testid=loadout-open]', wait: '.lo-card' },
  'loadout-deck': {
    kind: 'app',
    enterLobby: true,
    steps: [
      { click: '[data-testid=loadout-open]', wait: '[data-testid=loadout-view-deck]' },
      { click: '[data-testid=loadout-view-deck]', wait: '.lo-op__pick' },
    ],
  },
  stats: {
    kind: 'app',
    enterLobby: true,
    seedStats: true,
    steps: [
      { clickVisible: '.hub-ach, .hub-plate--ach', wait: '.achv__more' },
      { click: '.achv__more', wait: '.st-tab' },
    ],
  },
  room: { kind: 'app', enterLobby: true, createRoom: true, wait: '.room-screen .rs-go' },
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function usageText() {
  return `Usage: node .agents/skills/currency-wars-ui-qa/scripts/capture.mjs [options]

Options:
  --screens <csv>          Built-in screen IDs or url:<path> (default: uikit,prep)
                           Built-ins: ${Object.keys(BUILTIN_SCREENS).join(', ')}
  --themes <csv>           astral, classic, official (default: astral,classic)
  --langs <csv>            Locale codes such as en,zh,ko,ja,zh-TW (default: en,zh)
  --text-sizes <csv>       sm, md, lg, xl (default: md)
  --viewports <csv>        WxH[:mobile|:desktop] (default: 1280x720,844x390; emulation mode is part of shot filenames)
  --before <git-ref>       Also capture matching "before" screenshots from a temporary detached git worktree
  --render <mode>          Override game-mock render mode: engine or fallback
  --version <id>           Lobby version pref for live app screens (default: act3autochess@V3_1)
  --no-assets              Simulate missing /assets/ (HTTP 404 + service worker bypass)
  --check-overflow         Record visible text overflow / clipping on buttons, tabs, chips, and pills
  --check-boxes <csv>      Toggle html[data-sp-official] and record offset box drifts > 2 px
  --full-page              Force full-page screenshots for all screens
  --no-full-page           Disable full-page screenshots (including uikit)
  --out <dir>              Output directory (default: .work/ui-qa/<timestamp>, must stay in .work/ or tmp)
  --allow-outside-work     Allow --out outside .work/ and system temp directory
  --timeout <ms>           Per-step timeout in ms (default: 30000)
  --help, -h               Show this help text
`;
}

function splitCsv(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Parse WxH[:mobile|:desktop] viewport specification. The label always carries the resolved emulation mode so same-size mobile/desktop captures never collide on disk. */
export function parseViewport(spec) {
  const m = /^(\d+)x(\d+)(?::(mobile|desktop))?$/i.exec(String(spec).trim());
  if (!m) throw new Error(`Invalid viewport "${spec}" (expected WxH or WxH:mobile)`);
  const width = Number(m[1]);
  const height = Number(m[2]);
  if (width < 200 || height < 200 || width > 5120 || height > 2880) {
    throw new Error(`Viewport out of supported range: ${spec}`);
  }
  const tag = m[3]?.toLowerCase();
  const isMobile = tag ? tag === 'mobile' : width <= 900 && height <= 500;
  return { width, height, mobile: isMobile, label: `${width}x${height}-${isMobile ? 'mobile' : 'desktop'}` };
}

/** Sanitize a screen name for safe filenames. */
export function sanitizeSegment(raw) {
  return (
    String(raw)
      .trim()
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'screen'
  );
}

/** Resolve built-in IDs and custom `url:/path` or `name=url:/path` screen targets. */
export function resolveTargets(specs, { render = null } = {}) {
  if (!specs.length) throw new Error('At least one screen must be specified via --screens');
  return specs.map((spec) => {
    const eqUrl = /^([A-Za-z0-9._-]+)=url:(\/.*)$/.exec(spec);
    if (eqUrl) {
      return { id: sanitizeSegment(eqUrl[1]), kind: 'custom', path: eqUrl[2], wait: 'body' };
    }
    if (spec.startsWith('url:')) {
      const targetPath = spec.slice(4);
      if (!targetPath.startsWith('/')) throw new Error(`Custom URL must start with "/": ${spec}`);
      return { id: sanitizeSegment(targetPath), kind: 'custom', path: targetPath, wait: 'body' };
    }
    const def = BUILTIN_SCREENS[spec];
    if (!def) {
      throw new Error(`Unknown screen "${spec}". Built-ins: ${Object.keys(BUILTIN_SCREENS).join(', ')}`);
    }
    if (def.kind === 'mock' && render) {
      const url = new URL(def.path, 'http://127.0.0.1');
      url.searchParams.set('render', render);
      return { id: spec, ...def, path: `${url.pathname}${url.search}` };
    }
    return { id: spec, ...def };
  });
}

/** Parse CLI arguments into normalized options. */
export function parseArgs(argv) {
  const opts = {
    screens: ['uikit', 'prep'],
    themes: ['astral', 'classic'],
    langs: ['en', 'zh'],
    textSizes: ['md'],
    viewports: ['1280x720', '844x390'],
    before: null,
    render: null,
    version: 'act3autochess@V3_1',
    noAssets: false,
    checkOverflow: false,
    checkBoxes: [],
    fullPage: null,
    out: null,
    allowOutsideWork: false,
    timeout: 30000,
    help: false,
  };

  const nextVal = (i, flag) => {
    if (i + 1 >= argv.length) throw new Error(`Missing value for ${flag}`);
    return argv[i + 1];
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--screens') {
      opts.screens = splitCsv(nextVal(i++, arg));
    } else if (arg === '--themes') {
      opts.themes = splitCsv(nextVal(i++, arg));
    } else if (arg === '--langs') {
      opts.langs = splitCsv(nextVal(i++, arg));
    } else if (arg === '--text-sizes') {
      opts.textSizes = splitCsv(nextVal(i++, arg));
    } else if (arg === '--viewports') {
      opts.viewports = splitCsv(nextVal(i++, arg));
    } else if (arg === '--before') {
      opts.before = nextVal(i++, arg).trim();
    } else if (arg === '--render') {
      opts.render = nextVal(i++, arg).trim();
    } else if (arg === '--version') {
      opts.version = nextVal(i++, arg).trim();
    } else if (arg === '--no-assets') {
      opts.noAssets = true;
    } else if (arg === '--check-overflow') {
      opts.checkOverflow = true;
    } else if (arg === '--check-boxes') {
      opts.checkBoxes = splitCsv(nextVal(i++, arg));
    } else if (arg === '--full-page') {
      opts.fullPage = true;
    } else if (arg === '--no-full-page') {
      opts.fullPage = false;
    } else if (arg === '--out') {
      opts.out = nextVal(i++, arg).trim();
    } else if (arg === '--allow-outside-work') {
      opts.allowOutsideWork = true;
    } else if (arg === '--timeout') {
      opts.timeout = Number(nextVal(i++, arg));
      if (!Number.isFinite(opts.timeout) || opts.timeout < 1000) {
        throw new Error(`Invalid --timeout value: ${opts.timeout}`);
      }
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (opts.help) return opts;

  for (const th of opts.themes) {
    if (!VALID_THEMES.has(th)) throw new Error(`Invalid theme "${th}" (expected astral, classic, official)`);
  }
  for (const sz of opts.textSizes) {
    if (!VALID_TEXT_SIZES.has(sz)) throw new Error(`Invalid text size "${sz}" (expected sm, md, lg, xl)`);
  }
  if (opts.render && !VALID_RENDERS.has(opts.render)) {
    throw new Error(`Invalid --render "${opts.render}" (expected engine or fallback)`);
  }
  if (!opts.themes.length) throw new Error('At least one theme is required');
  if (!opts.langs.length) throw new Error('At least one lang is required');
  if (!opts.textSizes.length) throw new Error('At least one text size is required');
  if (!opts.viewports.length) throw new Error('At least one viewport is required');

  opts.parsedViewports = opts.viewports.map(parseViewport);
  opts.targets = resolveTargets(opts.screens, { render: opts.render });
  return opts;
}

/** Verify output directory stays inside gitignored .work/ or system tmp unless overridden. */
export function assertSafeOutputDir(outDir, { root = ROOT, allowOutsideWork = false } = {}) {
  const resolved = path.resolve(outDir);
  if (allowOutsideWork) return resolved;
  const allowedRoots = [path.resolve(root, '.work'), path.resolve(os.tmpdir()), '/tmp', '/private/tmp'];
  const ok = allowedRoots.some((base) => resolved === base || resolved.startsWith(`${base}${path.sep}`));
  if (!ok) {
    throw new Error(
      `Refusing to write screenshots outside .work/ or tmp (${resolved}). Pass --allow-outside-work to override.`,
    );
  }
  return resolved;
}

/** Build Chrome launch flags (always muted, deterministic DPR, no first-run prompts). */
export function buildChromeArgs(extra = []) {
  return [
    '--no-sandbox',
    '--no-first-run',
    '--mute-audio',
    '--force-device-scale-factor=1',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    ...extra,
  ];
}

/** Compare offset boxes between Official and Astral looks, returning drifts exceeding `tolerance` px. */
export function computeBoxDiffs(officialBoxes, astralBoxes, tolerance = 2) {
  const diffs = [];
  for (const [sel, offList] of Object.entries(officialBoxes || {})) {
    const astList = astralBoxes?.[sel];
    if (!astList) {
      diffs.push(`${sel}: missing when Astral layer is enabled`);
      continue;
    }
    if (astList.length !== offList.length) {
      diffs.push(`${sel}: count official=${offList.length} vs astral=${astList.length}`);
      continue;
    }
    for (let i = 0; i < offList.length; i++) {
      for (const prop of ['left', 'top', 'width', 'height']) {
        const delta = Math.abs(astList[i][prop] - offList[i][prop]);
        if (delta > tolerance) {
          diffs.push(`${sel}[${i}].${prop}: official=${offList[i][prop]} vs astral=${astList[i][prop]} (Δ${delta}px)`);
        }
      }
    }
  }
  return diffs;
}

/** Build deterministic shot filename shared across before/ and after/ directories. */
export function shotFilename({ screen, theme, lang, textSize, viewport, noAssets }) {
  const parts = [sanitizeSegment(screen), theme, sanitizeSegment(lang), textSize, viewport];
  if (noAssets) parts.push('noassets');
  return `${parts.join('__')}.png`;
}

/** Compute symlinks to link from repo root into a temporary detached git worktree. */
export function symlinksForWorktree(rootDir, worktreeDir, entries = WORKTREE_SYMLINKS) {
  const links = [];
  for (const rel of entries) {
    const src = path.join(rootDir, rel);
    const dst = path.join(worktreeDir, rel);
    if (existsSync(src) && !existsSync(dst)) {
      links.push({ rel, src, dst });
    }
  }
  return links;
}

/** Render a concise Markdown QA report and side-by-side comparison table. */
export function buildSummaryMarkdown(manifest) {
  const overflowEnabled = Boolean(manifest.options.checkOverflow);
  const boxSelectors = manifest.options.checkBoxes || [];

  function shotChecksCell(shot) {
    if (!shot) return '—';
    const parts = [];
    const errCount = shot.errors?.length || 0;
    parts.push(errCount ? `${errCount} error(s)` : 'errors OK');
    const overflowRun = shot.checksRun ? shot.checksRun.overflow : overflowEnabled;
    if (!overflowRun) {
      parts.push('overflow not checked');
    } else {
      const n = shot.overflows?.length || 0;
      parts.push(n ? `overflow: ${n} issue(s)` : 'overflow OK');
    }
    if (!boxSelectors.length) {
      parts.push('boxes not checked');
    } else if (shot.checksRun ? !shot.checksRun.boxes : shot.theme !== 'astral') {
      parts.push('boxes n/a (astral only)');
    } else {
      const n = shot.boxDiffs?.length || 0;
      parts.push(n ? `boxes: ${n} issue(s)` : 'boxes OK');
    }
    return parts.join(' · ');
  }

  const lines = [
    '# Currency Wars UI Visual QA Report',
    '',
    `- **Generated**: ${manifest.createdAt}`,
    `- **Head Commit**: \`${manifest.headSha}\``,
    `- **Before Ref**: ${manifest.beforeRef ? `\`${manifest.beforeRef}\` (\`${manifest.beforeSha}\`)` : 'None (after-only capture)'}`,
    `- **Matrix**: screens=\`${manifest.options.screens.join(',')}\` · themes=\`${manifest.options.themes.join(',')}\` · langs=\`${manifest.options.langs.join(',')}\` · textSizes=\`${manifest.options.textSizes.join(',')}\` · viewports=\`${manifest.options.viewports.join(',')}\`${manifest.options.noAssets ? ' · `no-assets=404`' : ''}`,
    `- **Checks**: console/page errors=always · overflow=${overflowEnabled ? 'enabled' : 'not checked'} · box drift=${boxSelectors.length ? `\`${boxSelectors.join(',')}\` (astral theme only)` : 'not checked'}`,
    '',
    '## Screenshots',
    '',
  ];

  const byKey = new Map();
  for (const shot of manifest.shots) {
    if (!byKey.has(shot.file)) byKey.set(shot.file, {});
    byKey.get(shot.file)[shot.side] = shot;
  }

  if (manifest.beforeRef) {
    lines.push('| Case | Before | After | Checks |');
    lines.push('| --- | --- | --- | --- |');
    for (const [file, pair] of byKey) {
      const meta = pair.after || pair.before;
      const label = `\`${meta.screen}\` · ${meta.theme} · \`${meta.lang}\` · ${meta.textSize} · ${meta.viewport}`;
      const beforeCell = pair.before ? `![before](./before/${file})` : '—';
      const afterCell = pair.after ? `![after](./after/${file})` : '—';
      lines.push(`| ${label} | ${beforeCell} | ${afterCell} | ${shotChecksCell(pair.after)} |`);
    }
  } else {
    lines.push('| Case | Capture | Checks |');
    lines.push('| --- | --- | --- |');
    for (const [file, pair] of byKey) {
      const meta = pair.after;
      const label = `\`${meta.screen}\` · ${meta.theme} · \`${meta.lang}\` · ${meta.textSize} · ${meta.viewport}`;
      lines.push(`| ${label} | ![after](./after/${file}) | ${shotChecksCell(meta)} |`);
    }
  }

  const findings = [];
  for (const shot of manifest.shots) {
    for (const e of shot.errors || []) findings.push(`- [${shot.side}] \`${shot.file}\` error: ${e}`);
    for (const o of shot.overflows || []) findings.push(`- [${shot.side}] \`${shot.file}\` overflow: ${o}`);
    for (const b of shot.boxDiffs || []) findings.push(`- [${shot.side}] \`${shot.file}\` box drift: ${b}`);
  }

  lines.push('', '## Automated Findings', '');
  if (findings.length) {
    lines.push(...findings);
  } else {
    const parts = ['zero console/page errors'];
    parts.push(overflowEnabled ? 'zero overflow issues' : 'overflow not checked (pass --check-overflow)');
    parts.push(
      boxSelectors.length
        ? 'zero box-drift issues on astral captures'
        : 'box drift not checked (pass --check-boxes <selectors>)',
    );
    lines.push(`None for enabled checks (${parts.join('; ')}).`);
  }
  lines.push('');
  return lines.join('\n');
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error('Chrome executable not found. Set CHROME_PATH to a Chrome/Chromium binary.');
}

function gitRev(ref, cwd = ROOT) {
  return execFileSync('git', ['rev-parse', '--short', ref], { cwd, encoding: 'utf8' }).trim();
}

function startChildServer(cwd) {
  return new Promise((resolve, reject) => {
    const code = [
      "import { startServer } from './server/index.js';",
      "const srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true });",
      'process.stdout.write(`READY ${srv.port}\\n`);',
      'const stop = () => srv.close().finally(() => process.exit(0));',
      "process.on('SIGTERM', stop);",
      "process.on('SIGINT', stop);",
    ].join(' ');
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, SP_TEST_MODE: '1' },
    });
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`Server in ${cwd} timed out before READY.\n${stderr}`));
    }, 20000);

    child.stdout.on('data', (chunk) => {
      const m = /READY (\d+)/.exec(chunk.toString());
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({
          port: Number(m[1]),
          close: () =>
            new Promise((done) => {
              if (child.exitCode !== null) return done();
              const killTimer = setTimeout(() => child.kill('SIGKILL'), 2500);
              child.once('exit', () => {
                clearTimeout(killTimer);
                done();
              });
              child.kill('SIGTERM');
            }),
        });
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.once('exit', (codeVal) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Server in ${cwd} exited early (${codeVal}).\n${stderr}`));
      }
    });
  });
}

async function buildSeedStatsPayload(rootDir, version = 'act3autochess@V3_1') {
  const fixturePath = path.join(rootDir, 'test/fixtures/stats-results.json');
  const bandsPath = path.join(rootDir, 'data/bands.json');
  if (!existsSync(fixturePath) || !existsSync(bandsPath)) return null;
  const { buildRecord, STATS_VERSION } = await import(path.join(rootDir, 'public/js/ui/stats.js'));
  const fix = JSON.parse(readFileSync(fixturePath, 'utf8'));
  const bands = Object.keys(JSON.parse(readFileSync(bandsPath, 'utf8')));
  const recs = [];
  for (let i = 0; i < 6; i++) {
    const res = JSON.parse(JSON.stringify(fix[['solo-normal', 'coop4-hard', 'coop4-abyss'][i % 3]]));
    const solo = i % 3 === 0;
    const diff = ['FUNNY', 'NORMAL', 'HARD', 'ABYSS'][i % 4];
    const win = i % 2 === 0;
    Object.assign(res, {
      seed: 2000 + i,
      difficulty: diff,
      modeId: `mode_${solo ? 'single' : 'multi'}_${diff.toLowerCase()}`,
      victory: win,
      reason: win ? 'victory' : 'defeat',
      roundsPassed: win ? 14 : 6,
    });
    const selfRow = res.players.find((p) => p.playerId === 'p_0');
    if (selfRow)
      Object.assign(selfRow, {
        bandId: bands[i % bands.length],
        victory: win,
        alive: win,
        roundsPassed: res.roundsPassed,
      });
    recs.unshift(
      buildRecord(res, {
        myId: 'p_0',
        roomMode: solo ? 'solo' : 'coop',
        now: Date.now() - i * 3600e3,
        version: i < 4 ? version : null,
      }),
    );
  }
  return JSON.stringify({ v: STATS_VERSION, records: recs });
}

async function applyLookInPage(page, theme) {
  await page.evaluate(async (mode) => {
    try {
      const [{ applyThemeTo }, { CLASSIC_PACK }] = await Promise.all([
        import('/shared/uiTheme.js'),
        import('/shared/uiThemePresets.js'),
      ]);
      if (mode === 'astral') {
        applyThemeTo(document.documentElement, null);
      } else if (mode === 'classic') {
        applyThemeTo(document.documentElement, CLASSIC_PACK);
      } else if (mode === 'official') {
        applyThemeTo(document.documentElement, { ...CLASSIC_PACK, id: 'qa_official', official: true });
      }
    } catch {
      if (mode === 'official') document.documentElement.setAttribute('data-sp-official', '');
      else document.documentElement.removeAttribute('data-sp-official');
    }
  }, theme);
  await wait(80);
}

async function freezeAnimations(page) {
  await page.evaluate(() => {
    const id = '__qa_freeze_anim__';
    if (document.getElementById(id)) return;
    const s = document.createElement('style');
    s.id = id;
    s.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }';
    document.head.append(s);
  });
}

async function clickVisible(page, selector) {
  const clicked = await page.evaluate((sel) => {
    const el = [...document.querySelectorAll(sel)].find((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!el) return false;
    el.click();
    return true;
  }, selector);
  if (!clicked) throw new Error(`No visible element matched "${selector}"`);
}

async function runOverflowCheck(page) {
  return page.evaluate(() => {
    const sels = 'button:not(.scard), .btn, .tab, .lo-tab, .st-tab, .lo-chip, .sbtn, .proto-start, [role="tab"]';
    const issues = [];
    for (const el of document.querySelectorAll(sels)) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const text = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      if (!text) continue;
      if (el.scrollWidth > el.clientWidth + 2 && cs.overflowX !== 'visible') {
        const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
        issues.push(
          `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''} "${text}" scrollW=${el.scrollWidth} > clientW=${el.clientWidth}`,
        );
      }
    }
    return issues;
  });
}

async function measureBoxes(page, selectors) {
  return page.evaluate((sels) => {
    const out = {};
    for (const s of sels) {
      const els = [...document.querySelectorAll(s)];
      if (!els.length) continue;
      out[s] = els.map((el) => ({
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
      }));
    }
    return out;
  }, selectors);
}

async function captureOne({ browser, baseUrl, target, theme, lang, textSize, viewport, opts, statsPayload, outFile }) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (opts.noAssets && /404|Failed to load resource/i.test(text)) return;
    errors.push(`console.error: ${text}`);
  });

  try {
    await page.setViewport({
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      isMobile: viewport.mobile,
      hasTouch: viewport.mobile,
    });

    if (opts.noAssets) {
      await page.setBypassServiceWorker(true);
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        try {
          const u = new URL(req.url());
          if (u.pathname.startsWith('/assets/')) {
            req.respond({ status: 404, contentType: 'text/plain', body: 'not found' });
            return;
          }
        } catch {
          /* ignore */
        }
        req.continue();
      });
    }

    await page.evaluateOnNewDocument(
      (cfg) => {
        if (window.top !== window) return;
        if (!/^https?:$/.test(location.protocol)) return;
        globalThis.__SP_ENTRY_FILM__ = 'off';
        localStorage.setItem(`sp.pref.release-seen.${cfg.appVersion}`, '1');
        localStorage.setItem('sp.pref.lang', JSON.stringify(cfg.lang));
        localStorage.setItem(
          'sp.pref.settings',
          JSON.stringify({
            muted: true,
            uiTheme: cfg.theme === 'classic' ? cfg.classicId : '',
            textSize: cfg.textSize,
          }),
        );
        localStorage.setItem('sp.pref.lobby.version', JSON.stringify(cfg.version));
        if (cfg.statsPayload) localStorage.setItem('sp.pref.stats', cfg.statsPayload);
        if (cfg.enterLobby) {
          localStorage.setItem('sp.name', 'Doctor');
          sessionStorage.setItem('sp.entered', '1');
        }
      },
      {
        appVersion: APP_VERSION,
        lang,
        theme,
        classicId: CLASSIC_ID,
        textSize,
        version: opts.version,
        enterLobby: Boolean(target.enterLobby),
        statsPayload: target.seedStats ? statsPayload : null,
      },
    );

    const urlPath = target.kind === 'app' ? `/?lang=${encodeURIComponent(lang)}` : target.path;
    await page.goto(`${baseUrl}${urlPath}`, { waitUntil: 'load', timeout: opts.timeout });

    if (target.kind === 'mock') {
      await page.waitForFunction(() => Boolean(globalThis.__MOCK__), { timeout: opts.timeout });
      if (lang !== 'zh') {
        await page.evaluate(async () => {
          const { initLang } = await import('/js/ui/lang.js');
          await initLang();
          const u = new URL(location.href);
          const phase = u.searchParams.get('phase') || 'PREP';
          const variant = u.searchParams.get('variant') || '';
          const { PHASE } = await import('/shared/constants.js');
          globalThis.__MOCK__?.setPhase?.(PHASE[phase] || PHASE.PREP, variant);
        });
        await wait(250);
      }
      if (target.steps) {
        for (const step of target.steps) {
          if (step.waitBefore) await page.waitForSelector(step.waitBefore, { visible: true, timeout: opts.timeout });
          if (step.clickVisible) await clickVisible(page, step.clickVisible);
          else if (step.click) await page.click(step.click);
          if (step.wait) await page.waitForSelector(step.wait, { visible: true, timeout: opts.timeout });
          await wait(200);
        }
      }
    } else if (target.kind === 'app') {
      if (target.enterLobby) {
        await page.waitForSelector('.lobby-hub', { visible: true, timeout: opts.timeout });
        await wait(250);
      }
      if (target.createRoom) {
        await page.waitForFunction(() => globalThis.__SP__?.store.get().connection.status === 'online', {
          timeout: opts.timeout,
        });
        await page.evaluate((ver) => {
          return globalThis.__SP__.net.request('room.create', {
            mode: 'coop',
            difficulty: 'HARD',
            version: ver,
          });
        }, opts.version);
      }
      if (target.steps) {
        for (const step of target.steps) {
          if (step.waitBefore) await page.waitForSelector(step.waitBefore, { visible: true, timeout: opts.timeout });
          if (step.clickVisible) await clickVisible(page, step.clickVisible);
          else if (step.click) await page.click(step.click);
          if (step.wait) await page.waitForSelector(step.wait, { visible: true, timeout: opts.timeout });
          await wait(200);
        }
      } else {
        if (target.clickVisible) await clickVisible(page, target.clickVisible);
        else if (target.click) await page.click(target.click);
      }
    }

    if (target.wait) {
      await page.waitForSelector(target.wait, { timeout: opts.timeout });
    }

    await applyLookInPage(page, theme);
    await freezeAnimations(page);
    await page.evaluate(() => document.fonts?.ready);
    await wait(target.kind === 'mock' ? 500 : 250);

    const overflows = opts.checkOverflow ? await runOverflowCheck(page) : [];
    let boxDiffs = [];
    const boxesRun = opts.checkBoxes.length > 0 && theme === 'astral';
    if (boxesRun) {
      await applyLookInPage(page, 'official');
      const offBoxes = await measureBoxes(page, opts.checkBoxes);
      await applyLookInPage(page, 'astral');
      const onBoxes = await measureBoxes(page, opts.checkBoxes);
      boxDiffs = computeBoxDiffs(offBoxes, onBoxes, 2);
    }

    const fullPage = opts.fullPage !== null ? opts.fullPage : Boolean(target.fullPageDefault);
    await page.screenshot({ path: outFile, fullPage });

    return { errors, overflows, boxDiffs, checksRun: { overflow: Boolean(opts.checkOverflow), boxes: boxesRun } };
  } finally {
    await ctx.close().catch(() => {});
  }
}

async function runCli(argv) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(usageText());
    return 0;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outDir = assertSafeOutputDir(opts.out || path.join(ROOT, '.work', 'ui-qa', stamp), {
    root: ROOT,
    allowOutsideWork: opts.allowOutsideWork,
  });
  const afterDir = path.join(outDir, 'after');
  const beforeDir = path.join(outDir, 'before');
  mkdirSync(afterDir, { recursive: true });
  if (opts.before) mkdirSync(beforeDir, { recursive: true });

  const chromePath = findChrome();
  const puppeteer = (await import('puppeteer-core')).default;
  const statsPayload = await buildSeedStatsPayload(ROOT, opts.version);

  let browser = null;
  let afterSrv = null;
  let beforeSrv = null;
  let worktreeDir = null;
  let cleaning = false;

  const cleanup = async () => {
    if (cleaning) return;
    cleaning = true;
    await browser?.close().catch(() => {});
    await afterSrv?.close().catch(() => {});
    await beforeSrv?.close().catch(() => {});
    if (worktreeDir) {
      try {
        execFileSync('git', ['worktree', 'remove', '--force', worktreeDir], { cwd: ROOT, stdio: 'ignore' });
      } catch {
        rmSync(worktreeDir, { recursive: true, force: true });
      }
    }
  };

  const onSignal = (sig) => {
    cleanup().finally(() => process.exit(sig === 'SIGINT' ? 130 : 143));
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  try {
    const headSha = gitRev('HEAD');
    let beforeSha = null;

    afterSrv = await startChildServer(ROOT);

    if (opts.before) {
      beforeSha = gitRev(opts.before);
      worktreeDir = path.join(ROOT, '.work', `ui-qa-wt-${process.pid}-${Date.now()}`);
      execFileSync('git', ['worktree', 'add', '--detach', worktreeDir, opts.before], { cwd: ROOT, stdio: 'pipe' });
      for (const link of symlinksForWorktree(ROOT, worktreeDir)) {
        mkdirSync(path.dirname(link.dst), { recursive: true });
        symlinkSync(link.src, link.dst);
      }
      beforeSrv = await startChildServer(worktreeDir);
    }

    browser = await puppeteer.launch({
      executablePath: chromePath,
      headless: true,
      args: buildChromeArgs(),
    });

    const sides = [{ side: 'after', baseUrl: `http://127.0.0.1:${afterSrv.port}`, dir: afterDir }];
    if (beforeSrv) {
      sides.unshift({ side: 'before', baseUrl: `http://127.0.0.1:${beforeSrv.port}`, dir: beforeDir });
    }

    const shots = [];
    for (const { side, baseUrl, dir } of sides) {
      for (const target of opts.targets) {
        for (const theme of opts.themes) {
          for (const lang of opts.langs) {
            for (const textSize of opts.textSizes) {
              for (const viewport of opts.parsedViewports) {
                const file = shotFilename({
                  screen: target.id,
                  theme,
                  lang,
                  textSize,
                  viewport: viewport.label,
                  noAssets: opts.noAssets,
                });
                const outFile = path.join(dir, file);
                const result = await captureOne({
                  browser,
                  baseUrl,
                  target,
                  theme,
                  lang,
                  textSize,
                  viewport,
                  opts,
                  statsPayload,
                  outFile,
                });
                shots.push({
                  side,
                  screen: target.id,
                  theme,
                  lang,
                  textSize,
                  viewport: viewport.label,
                  file,
                  path: outFile,
                  ...result,
                });
                process.stdout.write(`[${side}] ${file}\n`);
              }
            }
          }
        }
      }
    }

    const manifest = {
      createdAt: new Date().toISOString(),
      headSha,
      beforeRef: opts.before,
      beforeSha,
      outDir,
      options: {
        screens: opts.screens,
        themes: opts.themes,
        langs: opts.langs,
        textSizes: opts.textSizes,
        viewports: opts.viewports,
        noAssets: opts.noAssets,
        checkOverflow: opts.checkOverflow,
        checkBoxes: opts.checkBoxes,
      },
      shots,
    };

    const manifestPath = path.join(outDir, 'manifest.json');
    const summaryPath = path.join(outDir, 'summary.md');
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    writeFileSync(summaryPath, buildSummaryMarkdown(manifest));

    process.stdout.write(`\nWrote ${shots.length} screenshot(s) to ${outDir}\nSummary: ${summaryPath}\n`);
    return 0;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await cleanup();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      process.stderr.write(`capture.mjs error: ${err?.message || err}\n`);
      process.exitCode = 1;
    });
}
