// test/ui/room-settle-astral.browser.test.js — the Astral room and settlement layers
// (public/css/screens/room-astral.css and settle-astral.css) and useOfficialLook() gating as headless Chrome renders
// the real app:
// - toggling html[data-sp-official] (true official base look + JS sprites vs Astral look + sprite gating) preserves
//   layout boxes across every matched element on Room and Settlement (desktop 1280×720 and phone 844×390);
// - Regulation (act3autochess) disabled Start & ready+disabled buttons stay readable and dark, without season/ready
//   specificity overrides;
// - .rs-tools button styling stays scoped to the top bar and does not leak into the nested Settings modal;
// - Settlement radar intro, defeat styling, Classic preset, and official-art restoration on OfficialSprite /
//   ResultView --result-bg work cleanly with zero page errors.
//
// Opt-in (starts Chrome): RENDER_E2E=1 node --test test/ui/room-settle-astral.browser.test.js

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { seedReleaseRead } from '../helpers/releaseNotes.js';
import { CLASSIC_TOKENS } from '../../shared/uiThemePresets.js';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const enabled = process.env.RENDER_E2E === '1' && existsSync(CHROME);
const skip = enabled ? false : 'set RENDER_E2E=1 (needs Chrome)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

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
      const expectedPaper = await resolveCssColor(page, 'var(--paper)');
      const expectedAccent400 = await resolveCssColor(page, 'var(--accent-400)');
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
      assert.notEqual(goStates.plainDisabled.bg, expectedPaper);
      assert.notEqual(goStates.plainDisabled.bg, expectedAccent400);
      assert.equal(goStates.readyDisabled.color, expectedTextLo);
      assert.notEqual(goStates.readyDisabled.bg, expectedPaper);
      assert.notEqual(goStates.readyDisabled.bg, expectedAccent400);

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

      // Finding 4 regression: true official-look ON vs OFF across all matched elements on desktop and phone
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
      const classicBg = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--bg-0').trim(),
      );
      assert.equal(classicBg, '#0c0f0e');
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test('settle-astral.css preserves desktop/phone layout boxes, handles intro & defeat, restores official sprites, and supports Classic preset', async () => {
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
        const cs = getComputedStyle(tile);
        return { bg: cs.backgroundColor, color: cs.color };
      });
      assert.equal(winIntro.bg, await resolveCssColor(page, 'var(--gold)'));
      assert.equal(winIntro.color, await resolveCssColor(page, 'var(--text-on-paper)'));

      await page.waitForSelector('.sself__title', { visible: true, timeout: 10000 });
      await page.evaluate(() => document.fonts.ready);

      // 2. Check asset manifest presence so OfficialSprite mount assertions are accurate with or without extracted packs
      const assets = await page.evaluate(async () => {
        try {
          const r = await fetch('/data/assets.json');
          if (!r.ok) return {};
          return await r.json();
        } catch {
          return {};
        }
      });
      const hasBg = Boolean(assets?.['settle/bg_01']);
      const hasFrame = Boolean(assets?.['settle/role_list_01']);
      const hasTeamBg = Boolean(assets?.['settle/team_bg']);

      // 3. SelfPage layout parity on desktop and phone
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

      // 4. OfficialSprite gating & restoration on SelfPage
      const selfAstral = await page.evaluate(() => ({
        bgCount: document.querySelectorAll('img.sprite.sself__bg').length,
        frameCount: document.querySelectorAll('img.sprite.sop__frame').length,
        btnVis: getComputedStyle(document.querySelector('.settle__next .settle__btnbg')).visibility,
      }));
      assert.equal(selfAstral.bgCount, 0);
      assert.equal(selfAstral.frameCount, 0);
      assert.equal(selfAstral.btnVis, 'hidden');

      await setOfficialLook(page, true);
      const selfOfficial = await page.evaluate(() => ({
        bgCount: document.querySelectorAll('img.sprite.sself__bg').length,
        frameCount: document.querySelectorAll('img.sprite.sop__frame').length,
        btnVis: getComputedStyle(document.querySelector('.settle__next .settle__btnbg')).visibility,
      }));
      assert.equal(selfOfficial.btnVis, 'visible');
      if (hasBg) assert.ok(selfOfficial.bgCount > 0, 'sself__bg OfficialSprite mounts under data-sp-official');
      if (hasFrame) assert.ok(selfOfficial.frameCount > 0, 'sop__frame OfficialSprite mounts under data-sp-official');

      await setOfficialLook(page, false);
      assert.equal(await page.$$eval('img.sprite.sself__bg', (els) => els.length), 0);

      // 5. TeamPage layout parity (desktop & phone) and OfficialSprite restoration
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
      assert.equal(await page.$$eval('img.sprite.steam__bg', (els) => els.length), 0);
      await setOfficialLook(page, true);
      if (hasTeamBg) {
        assert.ok(
          (await page.$$eval('img.sprite.steam__bg', (els) => els.length)) > 0,
          'steam__bg OfficialSprite mounts under data-sp-official',
        );
      }
      await setOfficialLook(page, false);

      // 6. ResultView layout parity (desktop & phone) and --result-bg restoration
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
      assert.equal(await page.$eval('.result__bg', (el) => el.style.getPropertyValue('--result-bg').trim()), '');
      await setOfficialLook(page, true);
      if (hasBg) {
        assert.notEqual(
          await page.$eval('.result__bg', (el) => el.style.getPropertyValue('--result-bg').trim()),
          '',
          'ResultView restores --result-bg under data-sp-official',
        );
      }
      await setOfficialLook(page, false);

      // 7. Classic preset compatibility on Settlement (ResultView -> TeamPage -> SelfPage)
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
      // Return from ResultView to TeamPage and reset to built-in Astral
      await page.click('.result__foot .btn');
      await page.waitForSelector('.steam__title', { visible: true });
      await page.evaluate(async () => {
        const { updateSettings } = await import('/js/ui/settings.js');
        updateSettings({ uiTheme: 'builtin' });
      });

      // 8. Defeat state (intro, SelfPage, TeamPage, ResultView)
      await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=RESULT&variant=defeat`, {
        waitUntil: 'networkidle0',
      });
      await page.waitForSelector('.sintro.is-lose .sintro__core .sintro__tile', { visible: true, timeout: 10000 });
      const expectedRed = await resolveCssColor(page, 'var(--red-premium)');
      const expectedBg0 = await resolveCssColor(page, 'var(--bg-0)');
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
      const cutStyle = await page.evaluate(() => {
        const el = document.querySelector('.tcard__cut');
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { color: cs.color, bg: cs.backgroundColor };
      });
      if (cutStyle) {
        assert.equal(cutStyle.color, expectedRed);
        assert.notEqual(cutStyle.bg, await resolveCssColor(page, 'var(--red)'));
      }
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
});
