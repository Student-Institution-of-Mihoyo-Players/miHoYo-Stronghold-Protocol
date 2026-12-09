// test/ui/room-settle-astral.browser.test.js — the Astral room and settlement layers
// (public/css/screens/room-astral.css and settle-astral.css) and useOfficialLook() gating as headless Chrome renders
// the real app:
// - toggling html[data-sp-official] (true official base look + JS sprites vs Astral look + sprite gating) preserves
//   layout boxes across every matched element on Room and Settlement (desktop 1280×720 and phone 844×390);
// - Regulation (act3autochess) disabled Start & ready+disabled buttons stay readable and dark, without season/ready
//   specificity overrides;
// - .rs-tools button styling stays scoped to the top bar and does not leak into the nested Settings modal;
// - Settlement radar intro, defeat styling + disconnected-player .tcard__cut badge, and Classic preset work cleanly;
// - Fallback-only (404 /assets/) verification checks fallback glyphs, NO INFO text, SPAN button fallbacks, and
//   ResultView --result-bg gating unconditionally;
// - Asset-backed verification (skipped explicitly via node:test only when public/assets/ui/settle PNGs are absent)
//   verifies actual mounted & decoded OfficialSprite / Sprite <img> elements and unmounting on toggle.
//
// Opt-in (starts Chrome): RENDER_E2E=1 node --test test/ui/room-settle-astral.browser.test.js

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedReleaseRead } from '../helpers/releaseNotes.js';
import { CLASSIC_TOKENS } from '../../shared/uiThemePresets.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const enabled = process.env.RENDER_E2E === '1' && existsSync(CHROME);
const skip = enabled ? false : 'set RENDER_E2E=1 (needs Chrome)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const PERSONAL_BG_KEY = 'settle/settlemen_personal_success';
const PERSONAL_FAIL_BG_KEY = 'settle/settlemen_personal_fail';
const OP_FRAME_KEY = 'settle/operator_frame';
const PLATE_BG_KEY = 'settle/id_info_bg';
const TEAM_BG_KEY = 'settle/settlemen_teamshow_success';
const TEAM_FAIL_BG_KEY = 'settle/settlemen_teamshow_fail';
const LOGO_KEY = 'entry/season_logo_settle';
const REQUIRED_UI_KEYS = [
  PERSONAL_BG_KEY,
  PERSONAL_FAIL_BG_KEY,
  OP_FRAME_KEY,
  PLATE_BG_KEY,
  TEAM_BG_KEY,
  TEAM_FAIL_BG_KEY,
  LOGO_KEY,
];

const ASSETS_MANIFEST = JSON.parse(readFileSync(join(ROOT, 'data/assets.json'), 'utf8'));
const hasSettleAssetFiles = REQUIRED_UI_KEYS.every((k) => {
  const url = ASSETS_MANIFEST?.ui?.[k];
  return typeof url === 'string' && existsSync(join(ROOT, 'public', url.replace(/^\//, '')));
});
const assetSkip = hasSettleAssetFiles ? false : 'extracted public/assets/ui/settle/*.png not installed';

const ROOM_BOXES = [
  '.rs-top',
  '.rs-exit',
  '.rs-loadout',
  '.rs-key',
  '.rseat',
  '.rseat__strip',
  '.rseat__art',
  '.rseat__plate',
  '.rs-foot',
  '.rs-pill',
  '.rs-go.proto-start',
];

const SETTLE_SELF_BOXES = [
  '.sself__title',
  '.sself__rounds',
  '.splate',
  '.sop',
  '.sbonds',
  '.slv__bar',
  '.settle__next',
];
const SETTLE_TEAM_BOXES = ['.tcard', '.tcard__plate', '.steam__detail', '.settle__back'];
const SETTLE_DETAIL_BOXES = ['.result__hero', '.result__players', '.rcard', '.result__foot .btn'];

async function measureBoxes(page, selectors, label) {
  const result = await page.evaluate((sels) => {
    const out = {};
    const missing = [];
    for (const s of sels) {
      const els = [...document.querySelectorAll(s)];
      if (els.length === 0) {
        missing.push(s);
        continue;
      }
      out[s] = els.map((el) => ({
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
      }));
    }
    return { out, missing };
  }, selectors);
  assert.deepEqual(result.missing, [], `${label}: expected all selectors to match at least one element`);
  return result.out;
}

function assertBoxesMatch(before, after, label) {
  for (const [sel, bList] of Object.entries(before)) {
    const aList = after[sel];
    assert.ok(aList, `${label}: missing ${sel} when Astral layer is enabled`);
    assert.equal(aList.length, bList.length, `${label} ${sel} count: off=${bList.length} vs on=${aList.length}`);
    for (let i = 0; i < bList.length; i++) {
      const b = bList[i];
      const a = aList[i];
      for (const k of ['left', 'top', 'width', 'height']) {
        assert.ok(Math.abs(a[k] - b[k]) <= 2, `${label} ${sel}[${i}].${k}: official=${b[k]} vs astral=${a[k]}`);
      }
    }
  }
}

async function setOfficialLook(page, on) {
  await page.evaluate(
    (flag) =>
      new Promise((resolve) => {
        if (flag) document.documentElement.setAttribute('data-sp-official', '');
        else document.documentElement.removeAttribute('data-sp-official');
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }),
    on,
  );
  await wait(40);
}

async function resolveCssColor(page, expr) {
  return page.evaluate((val) => {
    const probe = document.createElement('span');
    probe.style.color = val;
    document.body.appendChild(probe);
    const out = getComputedStyle(probe).color;
    probe.remove();
    return out;
  }, expr);
}

async function resolveCssBg(page, expr) {
  return page.evaluate((val) => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = val;
    document.body.appendChild(probe);
    const out = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return out;
  }, expr);
}

async function waitImagesLoaded(page, selector, minCount = 1) {
  await page.waitForFunction(
    (sel, min) => {
      const els = [...document.querySelectorAll(sel)];
      return (
        els.length >= min && els.every((el) => el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0)
      );
    },
    { timeout: 10000 },
    selector,
    minCount,
  );
  return page.$$eval(selector, (els) => els.length);
}

async function markSeatDisconnected(page, seatIndex = 3) {
  await page.evaluate(async (idx) => {
    const { store } = await import('/js/store.js');
    const res = store.get().match.result;
    store.patch('match', {
      result: {
        ...res,
        players: res.players.map((p, i) => (i === idx ? { ...p, left: true } : p)),
      },
    });
  }, seatIndex);
}

describe('room and settlement Astral layers in headless Chrome', { skip }, () => {
  let srv, browser, base;

  before(async () => {
    const puppeteer = (await import('puppeteer-core')).default;
    const { startServer } = await import('../../server/index.js');
    srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
    base = `http://127.0.0.1:${srv.port}`;
    browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: true,
      args: ['--no-sandbox', '--mute-audio'],
    });
  });

  after(async () => {
    await browser?.close();
    await srv?.close();
  });

  test('room-astral.css preserves layout boxes, scopes .rs-tools away from SettingsModal, keeps Regulation disabled Start readable, and supports Classic preset', async () => {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
      await seedReleaseRead(page);
      await page.evaluateOnNewDocument(() => {
        localStorage.setItem('sp.name', 'Tester');
        sessionStorage.setItem('sp.entered', '1');
      });
      await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () =>
          globalThis.__SP__?.store.get().connection.status === 'online' && !!document.querySelector('.lobby-screen'),
        { timeout: 25000 },
      );
      await page.evaluate(() =>
        globalThis.__SP__.net.request('room.create', {
          mode: 'coop',
          difficulty: 'HARD',
          version: 'act3autochess@V3_1',
        }),
      );
      await page.waitForSelector('.room-screen .rs-go', { visible: true, timeout: 15000 });
      await page.evaluate(() => document.fonts.ready);

      const season = await page.$eval('.rs', (el) => el.dataset.season);
      assert.equal(season, 'act3autochess');

      // Finding 1 regression: Regulation disabled Start & ready+disabled Start stay dark with readable --text-lo ink
      const expectedTextLo = await resolveCssColor(page, 'var(--text-lo)');
      const expectedDisabledBg = await resolveCssBg(page, 'rgb(var(--bg-1-rgb) / 0.9)');
      const goStates = await page.evaluate(() => {
        const btn = document.querySelector('.rs-go.proto-start');
        const wasDisabled = btn.disabled;
        const hadReady = btn.classList.contains('is-ready');
        const read = () => ({
          color: getComputedStyle(btn).color,
          bg: getComputedStyle(btn, '::after').backgroundColor,
        });
        btn.disabled = true;
        btn.classList.remove('is-ready');
        const plainDisabled = read();
        btn.classList.add('is-ready');
        const readyDisabled = read();
        btn.disabled = wasDisabled;
        if (!hadReady) btn.classList.remove('is-ready');
        return { plainDisabled, readyDisabled };
      });
      assert.equal(goStates.plainDisabled.color, expectedTextLo);
      assert.equal(goStates.plainDisabled.bg, expectedDisabledBg);
      assert.equal(goStates.readyDisabled.color, expectedTextLo);
      assert.equal(goStates.readyDisabled.bg, expectedDisabledBg);

      // P2 #5 regression: room .t-dim labels over sky / empty plate stay lifted to --text-md
      const expectedTextMd = await resolveCssColor(page, 'var(--text-md)');
      assert.equal(
        await page.$eval('.rseat__plate--empty .seat__state.t-dim', (el) => getComputedStyle(el).color),
        expectedTextMd,
      );
      assert.equal(await page.$eval('.rs .specbar__label .t-dim', (el) => getComputedStyle(el).color), expectedTextMd);

      // Finding 2 regression: SettingsModal opens inside .rs-tools and keeps standard non-transparent .btn--secondary appearance
      await page.click('.rs-tools [data-testid="settings-btn"]');
      await page.waitForSelector('.rs-tools .modal', { visible: true, timeout: 10000 });
      const modalBtnBg = await page.evaluate(() => {
        const b = document.querySelector('.rs-tools .modal .btn--secondary.set-guide');
        if (!b) return null;
        const cs = getComputedStyle(b);
        return {
          tokenBg: cs.getPropertyValue('--btn-bg').trim(),
          computedBg: cs.backgroundColor,
        };
      });
      assert.ok(modalBtnBg, 'expected .btn--secondary.set-guide inside SettingsModal');
      assert.notEqual(modalBtnBg.tokenBg, 'transparent');
      assert.notEqual(modalBtnBg.computedBg, 'rgba(0, 0, 0, 0)');
      await page.click('.rs-tools .modal .modal__actions .btn--primary');
      await page.waitForFunction(() => !document.querySelector('.rs-tools .modal'));

      // True official-look ON vs OFF across all matched elements on desktop and phone
      for (const [w, h] of [
        [1280, 720],
        [844, 390],
      ]) {
        await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
        await wait(120);
        await setOfficialLook(page, true);
        const off = await measureBoxes(page, ROOM_BOXES, `room official ${w}×${h}`);
        await setOfficialLook(page, false);
        const on = await measureBoxes(page, ROOM_BOXES, `room astral ${w}×${h}`);
        assertBoxesMatch(off, on, `room ${w}×${h}`);
      }

      // Classic preset switches room accent/surfaces without errors
      await page.evaluate(async () => {
        const { updateSettings } = await import('/js/ui/settings.js');
        updateSettings({ uiTheme: 'preset:classic' });
      });
      await wait(80);
      const classicTheme = await page.evaluate(() => ({
        bg0: getComputedStyle(document.documentElement).getPropertyValue('--bg-0').trim(),
        accent400: getComputedStyle(document.documentElement).getPropertyValue('--accent-400').trim(),
      }));
      assert.equal(classicTheme.bg0, CLASSIC_TOKENS['--bg-0']);
      assert.equal(classicTheme.accent400, CLASSIC_TOKENS['--accent-400']);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test('settle-astral.css preserves desktop/phone layout boxes and covers radar intro, defeat + disconnected badge, and Classic preset', async () => {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });

      // 1. Radar intro (.sintro) without prefers-reduced-motion, followed by SelfPage
      await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=RESULT`, {
        waitUntil: 'networkidle0',
      });
      await page.waitForSelector('.sintro__core .sintro__tile', { visible: true, timeout: 10000 });
      const winIntro = await page.evaluate(() => {
        const tile = document.querySelector('.sintro__core .sintro__tile');
        const foot = document.querySelector('small.sintro__foot');
        const cs = getComputedStyle(tile);
        return { bg: cs.backgroundColor, color: cs.color, footVis: foot ? getComputedStyle(foot).visibility : null };
      });
      assert.equal(winIntro.bg, await resolveCssColor(page, 'var(--gold)'));
      assert.equal(winIntro.color, await resolveCssColor(page, 'var(--text-on-paper)'));
      assert.equal(winIntro.footVis, 'hidden');

      await page.waitForSelector('.sself__title', { visible: true, timeout: 10000 });
      await page.evaluate(() => document.fonts.ready);

      // 2. Verify production assets.ui manifest contains every expected settlement key
      const manifestResp = await page.evaluate(async () => {
        const r = await fetch('/data/assets.json');
        return { ok: r.ok, ui: r.ok ? (await r.json()).ui || {} : {} };
      });
      assert.ok(manifestResp.ok, 'GET /data/assets.json succeeded');
      const manifestUi = manifestResp.ui;
      for (const key of REQUIRED_UI_KEYS) {
        assert.ok(manifestUi[key], `expected assets.ui['${key}'] in /data/assets.json`);
      }

      // 3. SelfPage layout parity on desktop and phone (official ON vs OFF)
      for (const [w, h] of [
        [1280, 720],
        [844, 390],
      ]) {
        await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
        await wait(100);
        await setOfficialLook(page, true);
        const selfOff = await measureBoxes(page, SETTLE_SELF_BOXES, `settle-self official ${w}×${h}`);
        await setOfficialLook(page, false);
        const selfOn = await measureBoxes(page, SETTLE_SELF_BOXES, `settle-self astral ${w}×${h}`);
        assertBoxesMatch(selfOff, selfOn, `settle-self ${w}×${h}`);
      }
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });

      // 4. TeamPage layout parity on desktop and phone
      await page.click('.settle__next');
      await page.waitForSelector('.steam__title', { visible: true });
      for (const [w, h] of [
        [1280, 720],
        [844, 390],
      ]) {
        await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
        await wait(100);
        await setOfficialLook(page, true);
        const teamOff = await measureBoxes(page, SETTLE_TEAM_BOXES, `settle-team official ${w}×${h}`);
        await setOfficialLook(page, false);
        const teamOn = await measureBoxes(page, SETTLE_TEAM_BOXES, `settle-team astral ${w}×${h}`);
        assertBoxesMatch(teamOff, teamOn, `settle-team ${w}×${h}`);
      }
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });

      // 5. ResultView layout parity on desktop and phone
      await page.click('.steam__detail');
      await page.waitForSelector('[data-testid="settle-detail"]', { visible: true });
      for (const [w, h] of [
        [1280, 720],
        [844, 390],
      ]) {
        await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
        await wait(100);
        await setOfficialLook(page, true);
        const detailOff = await measureBoxes(page, SETTLE_DETAIL_BOXES, `settle-detail official ${w}×${h}`);
        await setOfficialLook(page, false);
        const detailOn = await measureBoxes(page, SETTLE_DETAIL_BOXES, `settle-detail astral ${w}×${h}`);
        assertBoxesMatch(detailOff, detailOn, `settle-detail ${w}×${h}`);
      }
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });

      // 6. ResultView logo contrast and hidden ALLIANCE REPORT caption, then Classic preset compatibility
      const resultChecks = await page.evaluate(() => {
        const logoMicro = document.querySelector('.result__logo .micro');
        const briefMicro = document.querySelector('.result .brief-h .micro');
        const roundMicro = document.querySelector('.rcard__round .micro');
        return {
          logoColor: logoMicro ? getComputedStyle(logoMicro).color : null,
          briefVis: briefMicro ? getComputedStyle(briefMicro).visibility : null,
          roundColor: roundMicro ? getComputedStyle(roundMicro).color : null,
        };
      });
      assert.equal(resultChecks.logoColor, await resolveCssColor(page, 'var(--text-hi)'));
      assert.equal(resultChecks.briefVis, 'hidden');
      assert.equal(resultChecks.roundColor, await resolveCssColor(page, 'var(--text-md)'));

      await page.evaluate(async () => {
        const { updateSettings } = await import('/js/ui/settings.js');
        updateSettings({ uiTheme: 'preset:classic' });
      });
      await wait(80);
      const classicTheme = await page.evaluate(() => ({
        bg0: getComputedStyle(document.documentElement).getPropertyValue('--bg-0').trim(),
        accent400: getComputedStyle(document.documentElement).getPropertyValue('--accent-400').trim(),
      }));
      assert.equal(classicTheme.bg0, CLASSIC_TOKENS['--bg-0']);
      assert.equal(classicTheme.accent400, CLASSIC_TOKENS['--accent-400']);
      await page.click('.result__foot .btn');
      await page.waitForSelector('.steam__title', { visible: true });
      await page.evaluate(async () => {
        const { updateSettings } = await import('/js/ui/settings.js');
        updateSettings({ uiTheme: 'builtin' });
      });

      // 7. Defeat state (intro, SelfPage, TeamPage with disconnected player .tcard__cut, ResultView)
      await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=RESULT&variant=defeat`, {
        waitUntil: 'networkidle0',
      });
      await page.waitForSelector('.sintro.is-lose .sintro__core .sintro__tile', { visible: true, timeout: 10000 });
      const expectedRed = await resolveCssColor(page, 'var(--red-premium)');
      const expectedBg0 = await resolveCssColor(page, 'var(--bg-0)');
      const expectedCutBg = await resolveCssBg(page, 'rgb(var(--bg-0-rgb) / 0.92)');
      const loseIntro = await page.evaluate(() => {
        const tile = document.querySelector('.sintro.is-lose .sintro__core .sintro__tile');
        const cs = getComputedStyle(tile);
        return { bg: cs.backgroundColor, color: cs.color };
      });
      assert.equal(loseIntro.bg, expectedBg0);
      assert.equal(loseIntro.color, expectedRed);

      await page.waitForSelector('.sself.is-lose .sself__title', { visible: true, timeout: 10000 });
      assert.equal(await page.$eval('.sself.is-lose .sself__title', (el) => getComputedStyle(el).color), expectedRed);
      await page.click('.settle__next');
      await page.waitForSelector('.steam.is-lose .steam__title', { visible: true });

      // Disconnected-player badge (.tcard__cut) must be explicitly exercised and asserted
      await markSeatDisconnected(page, 3);
      await page.waitForSelector('.tcard__cut', { visible: true, timeout: 5000 });
      const cutStyle = await page.$eval('.tcard__cut', (el) => {
        const cs = getComputedStyle(el);
        return { color: cs.color, bg: cs.backgroundColor, shadow: cs.boxShadow };
      });
      assert.equal(cutStyle.color, expectedRed);
      assert.equal(cutStyle.bg, expectedCutBg);
      assert.notEqual(cutStyle.shadow, 'none');

      await page.click('.steam__detail');
      await page.waitForSelector('.result.is-lose .result__headline', { visible: true });
      assert.equal(
        await page.$eval('.result.is-lose .result__headline', (el) => getComputedStyle(el).color),
        expectedRed,
      );

      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test('settle fallback-only verification (assets 404): fallback glyphs, NO INFO, disconnected badge, and ResultView --result-bg gating', async () => {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        if (new URL(req.url()).pathname.startsWith('/assets/')) void req.respond({ status: 404, body: '' });
        else void req.continue();
      });

      await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=RESULT`, {
        waitUntil: 'networkidle0',
      });
      await page.waitForSelector('.sop__glyph', { visible: true, timeout: 10000 });
      await page.waitForSelector('.sop__noinfo', { visible: true, timeout: 10000 });

      const expectedTextLo = await resolveCssColor(page, 'var(--text-lo)');
      const expectedTextMd = await resolveCssColor(page, 'var(--text-md)');
      const expectedRed = await resolveCssColor(page, 'var(--red-premium)');
      const expectedCutBg = await resolveCssBg(page, 'rgb(var(--bg-0-rgb) / 0.92)');

      const selfFallback = await page.evaluate(() => {
        const btnBg = document.querySelector('.settle__next .settle__btnbg');
        return {
          glyphColor: getComputedStyle(document.querySelector('.sop__glyph')).color,
          noInfoColor: getComputedStyle(document.querySelector('.sop__noinfo')).color,
          logoTxtCount: document.querySelectorAll('.slogo__txt').length,
          btnTag: btnBg.tagName,
          btnVis: getComputedStyle(btnBg).visibility,
        };
      });
      assert.equal(selfFallback.glyphColor, expectedTextLo);
      assert.equal(selfFallback.noInfoColor, expectedTextMd);
      assert.equal(selfFallback.logoTxtCount, 1);
      assert.equal(selfFallback.btnTag, 'SPAN');
      assert.equal(selfFallback.btnVis, 'hidden');

      await setOfficialLook(page, true);
      assert.equal(
        await page.$eval('.settle__next .settle__btnbg', (el) => getComputedStyle(el).visibility),
        'visible',
      );
      await setOfficialLook(page, false);

      // TeamPage fallback glyph + disconnected-player badge under assetless mode
      await page.click('.settle__next');
      await page.waitForSelector('.tcard__glyph', { visible: true, timeout: 10000 });
      await markSeatDisconnected(page, 3);
      await page.waitForSelector('.tcard__cut', { visible: true, timeout: 5000 });
      const teamFallback = await page.evaluate(() => ({
        glyphColor: getComputedStyle(document.querySelector('.tcard__glyph')).color,
        cutColor: getComputedStyle(document.querySelector('.tcard__cut')).color,
        cutBg: getComputedStyle(document.querySelector('.tcard__cut')).backgroundColor,
      }));
      assert.equal(teamFallback.glyphColor, expectedTextLo);
      assert.equal(teamFallback.cutColor, expectedRed);
      assert.equal(teamFallback.cutBg, expectedCutBg);

      // ResultView --result-bg CSS variable gating depends on manifest URL (even when PNG returns 404)
      await page.click('.steam__detail');
      await page.waitForSelector('[data-testid="settle-detail"]', { visible: true });
      const liveTeamBgUrl = await page.evaluate(async (key) => {
        const r = await fetch('/data/assets.json');
        return (await r.json())?.ui?.[key] || '';
      }, TEAM_BG_KEY);
      assert.ok(liveTeamBgUrl, `live /data/assets.json has ui['${TEAM_BG_KEY}']`);
      assert.equal(await page.$eval('.result__bg', (el) => el.style.getPropertyValue('--result-bg').trim()), '');
      await setOfficialLook(page, true);
      assert.equal(
        await page.$eval('.result__bg', (el) => el.style.getPropertyValue('--result-bg').trim()),
        `url("${liveTeamBgUrl}")`,
      );
      await setOfficialLook(page, false);
      assert.equal(await page.$eval('.result__bg', (el) => el.style.getPropertyValue('--result-bg').trim()), '');

      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test('TeamPage .sbtn--primary clears faceted side diamonds without overlap in EN, KO, ZH, and data-text="xl"', async () => {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      for (const [lang, xl, expectedLabel] of [
        ['en', false, 'Back to Alliance'],
        ['en', true, 'Back to Alliance'],
        ['ko', false, '동맹으로 돌아가기'],
        ['zh-CN', false, '返回同盟'],
      ]) {
        await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=PREP`, {
          waitUntil: 'networkidle0',
        });
        await page.evaluate(
          async (code, useXl) => {
            const { initLang, switchLang } = await import('/js/ui/lang.js');
            const { updateSettings } = await import('/js/ui/settings.js');
            await initLang();
            await switchLang(code);
            updateSettings({ textSize: useXl ? 'xl' : 'sm' });
            globalThis.__MOCK__.setPhase('RESULT');
          },
          lang,
          xl,
        );
        await page.waitForSelector('.settle__next', { visible: true, timeout: 10000 });
        await page.click('.settle__next');
        await page.waitForSelector('.sbtn--primary > span', { visible: true, timeout: 10000 });
        await page.evaluate(() => document.fonts.ready);
        await wait(60);

        const metrics = await page.evaluate(() => {
          const btn = document.querySelector('.sbtn--primary');
          const ico = btn.querySelector('.icon');
          const lbl = btn.querySelector('span');
          const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
          const br = btn.getBoundingClientRect();
          const ir = ico.getBoundingClientRect();
          const lr = lbl.getBoundingClientRect();
          // Diamond art spans 0.10rem + 0.32rem = 0.42rem on each side inside ::after
          const diamondInsetPx = 0.42 * rem;
          return {
            text: lbl.textContent.trim(),
            scrollW: btn.scrollWidth,
            clientW: btn.clientWidth,
            lblScrollW: lbl.scrollWidth,
            lblClientW: lbl.clientWidth,
            leftClear: ir.left - (br.left + diamondInsetPx),
            rightClear: br.right - diamondInsetPx - lr.right,
          };
        });
        assert.equal(metrics.text, expectedLabel, `${lang} xl=${xl}: rendered label mismatch`);
        assert.ok(metrics.scrollW <= metrics.clientW + 1, `${lang} xl=${xl}: button overflows`);
        assert.ok(metrics.lblScrollW <= metrics.lblClientW + 1, `${lang} xl=${xl}: label truncates/overflows`);
        assert.ok(metrics.leftClear >= -0.5, `${lang} xl=${xl}: overlaps left diamond by ${-metrics.leftClear}px`);
        assert.ok(metrics.rightClear >= -0.5, `${lang} xl=${xl}: overlaps right diamond by ${-metrics.rightClear}px`);
      }
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test(
    'settle asset-backed official-art restoration: real settle/* sprites mount, decode, and unmount across SelfPage, TeamPage, and ResultView',
    { skip: assetSkip },
    async () => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      try {
        await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=RESULT`, {
          waitUntil: 'networkidle0',
        });
        await page.waitForSelector('.sself__title', { visible: true });

        // SelfPage under Astral: OfficialSprites unmounted, SettleButtonArt loaded IMG hidden via visibility
        const btnTag = await page.$eval('.settle__next .settle__btnbg', (el) => el.tagName);
        assert.equal(btnTag, 'IMG');
        await waitImagesLoaded(page, '.settle__next .settle__btnbg', 1);
        assert.equal(
          await page.$eval('.settle__next .settle__btnbg', (el) => getComputedStyle(el).visibility),
          'hidden',
        );
        for (const sel of [
          '.sself__bg > img.sprite',
          'img.sprite.sop__frame',
          'img.sprite.splate__namebg',
          'img.sprite.slogo__img',
        ]) {
          assert.equal(await page.$$eval(sel, (els) => els.length), 0, `Astral SelfPage omits ${sel}`);
        }
        assert.equal(await page.$$eval('.slogo__txt', (els) => els.length), 1);

        // Toggle data-sp-official ON: real OfficialSprite <img> elements mount & finish decoding
        await setOfficialLook(page, true);
        assert.equal(
          await page.$eval('.settle__next .settle__btnbg', (el) => getComputedStyle(el).visibility),
          'visible',
        );
        assert.equal(await waitImagesLoaded(page, '.sself__bg > img.sprite', 1), 1);
        assert.ok((await waitImagesLoaded(page, 'img.sprite.sop__frame', 8)) >= 8);
        assert.equal(await waitImagesLoaded(page, 'img.sprite.splate__namebg', 1), 1);
        assert.equal(await waitImagesLoaded(page, 'img.sprite.slogo__img', 1), 1);
        assert.equal(await page.$$eval('.slogo__txt', (els) => els.length), 0);

        // Toggle data-sp-official OFF: OfficialSprites unmount cleanly back to Astral fallbacks
        await setOfficialLook(page, false);
        for (const sel of [
          '.sself__bg > img.sprite',
          'img.sprite.sop__frame',
          'img.sprite.splate__namebg',
          'img.sprite.slogo__img',
        ]) {
          assert.equal(await page.$$eval(sel, (els) => els.length), 0, `Restored Astral SelfPage unmounts ${sel}`);
        }
        assert.equal(await page.$$eval('.slogo__txt', (els) => els.length), 1);

        // TeamPage: .steam__bg > img.sprite and img.sprite.tcard__platebg
        await page.click('.settle__next');
        await page.waitForSelector('.steam__title', { visible: true });
        assert.equal(await page.$$eval('.steam__bg > img.sprite', (els) => els.length), 0);
        assert.equal(await page.$$eval('img.sprite.tcard__platebg', (els) => els.length), 0);

        await setOfficialLook(page, true);
        assert.equal(await waitImagesLoaded(page, '.steam__bg > img.sprite', 1), 1);
        assert.equal(await waitImagesLoaded(page, 'img.sprite.tcard__platebg', 4), 4);

        await setOfficialLook(page, false);
        assert.equal(await page.$$eval('.steam__bg > img.sprite', (els) => els.length), 0);
        assert.equal(await page.$$eval('img.sprite.tcard__platebg', (els) => els.length), 0);

        // ResultView: --result-bg and img.sprite.result__logoimg
        await page.click('.steam__detail');
        await page.waitForSelector('[data-testid="settle-detail"]', { visible: true });
        const liveResultBgUrl = await page.evaluate(async (key) => {
          const r = await fetch('/data/assets.json');
          return (await r.json())?.ui?.[key] || '';
        }, TEAM_BG_KEY);
        assert.ok(liveResultBgUrl, `live /data/assets.json has ui['${TEAM_BG_KEY}']`);
        assert.equal(await page.$eval('.result__bg', (el) => el.style.getPropertyValue('--result-bg').trim()), '');
        assert.equal(await page.$$eval('img.sprite.result__logoimg', (els) => els.length), 0);
        assert.equal(await page.$$eval('.result__logo .micro', (els) => els.length), 1);

        await setOfficialLook(page, true);
        assert.equal(
          await page.$eval('.result__bg', (el) => el.style.getPropertyValue('--result-bg').trim()),
          `url("${liveResultBgUrl}")`,
        );
        assert.equal(await waitImagesLoaded(page, 'img.sprite.result__logoimg', 1), 1);
        assert.equal(await page.$$eval('.result__logo .micro', (els) => els.length), 0);

        await setOfficialLook(page, false);
        assert.equal(await page.$eval('.result__bg', (el) => el.style.getPropertyValue('--result-bg').trim()), '');
        assert.equal(await page.$$eval('img.sprite.result__logoimg', (els) => els.length), 0);
        assert.equal(await page.$$eval('.result__logo .micro', (els) => els.length), 1);

        assert.deepEqual(errors, []);
      } finally {
        await ctx.close();
      }
    },
  );
});
