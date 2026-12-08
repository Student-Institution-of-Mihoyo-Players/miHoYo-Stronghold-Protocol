// test/ui/room-settle-astral.browser.test.js — the Astral room and settlement layers
// (public/css/screens/room-astral.css and settle-astral.css) as headless Chrome renders the real app:
// - with both layers disabled vs enabled, Room and Settlement controls keep their layout boxes (desktop 1280×720
//   and phone 844×390);
// - toggling html[data-sp-official] steps aside cleanly so official-art themes recover the base look and sprites;
// - switching to the Classic colour preset (preset:classic) repaints Room and Settlement cleanly with zero page errors.
//
// Opt-in (starts Chrome): RENDER_E2E=1 node --test test/ui/room-settle-astral.browser.test.js

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { seedReleaseRead } from '../helpers/releaseNotes.js';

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

const SETTLE_SELF_BOXES = ['.sself__title', '.sself__rounds', '.splate', '.sop', '.sbonds', '.slv', '.settle__next'];
const SETTLE_TEAM_BOXES = ['.tcard', '.tcard__plate', '.steam__detail', '.settle__back'];
const SETTLE_DETAIL_BOXES = ['.result__headline', '.rcard', '.result__foot .btn'];

async function measureBoxes(page, selectors) {
  return page.evaluate((sels) => {
    const out = {};
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) continue;
      out[s] = {
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
      };
    }
    return out;
  }, selectors);
}

function assertBoxesMatch(before, after, label) {
  for (const [sel, b] of Object.entries(before)) {
    const a = after[sel];
    assert.ok(a, `${label}: missing ${sel} when Astral layer is enabled`);
    for (const k of ['left', 'top', 'width', 'height']) {
      assert.ok(Math.abs(a[k] - b[k]) <= 2, `${label} ${sel}.${k}: layer off=${b[k]} vs on=${a[k]}`);
    }
  }
}

async function setLayerDisabled(page, hrefPart, disabled) {
  await page.evaluate(
    (part, off) => {
      for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
        if (link.getAttribute('href')?.includes(part)) link.disabled = off;
      }
    },
    hrefPart,
    disabled,
  );
  await wait(80);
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

  test('room-astral.css preserves layout boxes on desktop and phone and supports Classic preset', async () => {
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
      await page.evaluate(() => globalThis.__SP__.net.request('room.create', { mode: 'coop', difficulty: 'HARD' }));
      await page.waitForSelector('.room-screen .rs-go', { visible: true, timeout: 15000 });
      await page.evaluate(() => document.fonts.ready);

      for (const [w, h] of [
        [1280, 720],
        [844, 390],
      ]) {
        await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
        await wait(120);
        await setLayerDisabled(page, 'room-astral.css', true);
        const off = await measureBoxes(page, ROOM_BOXES);
        await setLayerDisabled(page, 'room-astral.css', false);
        const on = await measureBoxes(page, ROOM_BOXES);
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

  test('settle-astral.css preserves layout boxes across SelfPage, TeamPage and ResultView, and steps aside for official themes', async () => {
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
      await page.evaluate(() => document.fonts.ready);

      // SelfPage boxes
      await setLayerDisabled(page, 'settle-astral.css', true);
      const selfOff = await measureBoxes(page, SETTLE_SELF_BOXES);
      await setLayerDisabled(page, 'settle-astral.css', false);
      const selfOn = await measureBoxes(page, SETTLE_SELF_BOXES);
      assertBoxesMatch(selfOff, selfOn, 'settle-self');

      // Official-art theme gate restores .settle__btnbg visibility
      const astralHidden = await page.$eval('.settle__next .settle__btnbg', (el) => getComputedStyle(el).visibility);
      assert.equal(astralHidden, 'hidden');
      await page.evaluate(() => document.documentElement.setAttribute('data-sp-official', ''));
      await wait(80);
      const officialVis = await page.$eval('.settle__next .settle__btnbg', (el) => getComputedStyle(el).visibility);
      assert.equal(officialVis, 'visible');
      await page.evaluate(() => document.documentElement.removeAttribute('data-sp-official'));
      await wait(80);

      // TeamPage boxes
      await page.click('.settle__next');
      await page.waitForSelector('.steam__title', { visible: true });
      await setLayerDisabled(page, 'settle-astral.css', true);
      const teamOff = await measureBoxes(page, SETTLE_TEAM_BOXES);
      await setLayerDisabled(page, 'settle-astral.css', false);
      const teamOn = await measureBoxes(page, SETTLE_TEAM_BOXES);
      assertBoxesMatch(teamOff, teamOn, 'settle-team');

      // ResultView boxes
      await page.click('.steam__detail');
      await page.waitForSelector('[data-testid="settle-detail"]', { visible: true });
      await setLayerDisabled(page, 'settle-astral.css', true);
      const detailOff = await measureBoxes(page, SETTLE_DETAIL_BOXES);
      await setLayerDisabled(page, 'settle-astral.css', false);
      const detailOn = await measureBoxes(page, SETTLE_DETAIL_BOXES);
      assertBoxesMatch(detailOff, detailOn, 'settle-detail');

      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
});
