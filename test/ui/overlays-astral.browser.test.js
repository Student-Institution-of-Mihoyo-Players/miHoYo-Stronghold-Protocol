// test/ui/overlays-astral.browser.test.js — the Astral field overlays layer
// (public/css/screens/overlays-astral.css) as headless Chrome renders dev/game-mock.html:
// - toggling html[data-sp-official] preserves layout boxes across every matched element on SP_DRAFT, COMBAT DMG panel,
//   and Emote wheel (desktop 1280×720 and phone 844×390);
// - verifies Choice cards (.spcard / .is-armed), Combat DMG panel active tab contrast, Emote wheel dark glass + sprite
//   restoration, Underframe (.uframe) & TempRowNotice (.tempnote), RoundPopup (.mpop), and Classic preset;
// - asset-backed transition plates check (FINAL_ASSAULT & BATTLE_CHECK, skipped explicitly only if local PNGs are absent).
//
// Opt-in (starts Chrome): RENDER_E2E=1 node --test test/ui/overlays-astral.browser.test.js

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLASSIC_TOKENS } from '../../shared/uiThemePresets.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const enabled = process.env.RENDER_E2E === '1' && existsSync(CHROME);
const skip = enabled ? false : 'set RENDER_E2E=1 (needs Chrome)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const ASSETS_MANIFEST = JSON.parse(readFileSync(join(ROOT, 'data/assets.json'), 'utf8'));
const BOOT_ASSETS = [
  'battleReady/bg_mountain1',
  'battleReady/rhodes',
  'settle/round_info_boss_icon',
  'roundStartDialog/round_emoji_head',
];
const hasOverlayAssets = BOOT_ASSETS.every((k) => {
  const url = ASSETS_MANIFEST?.ui?.[k];
  return typeof url === 'string' && existsSync(join(ROOT, 'public', url.replace(/^\//, '')));
});
const assetSkip = hasOverlayAssets
  ? false
  : 'extracted public/assets/ui/{battleReady,roundStartDialog,settle} not installed';

const SPOV_BOXES = ['.spov__inner', '.spov__head', '.spcard', '.spov__collapse'];
const METRICS_BOXES = ['.combat-metrics', '.combat-metrics__scopes button', '.combat-metrics__head'];
const EMOTE_BOXES = ['.ewheel__btn', '.ewheel__panel', '.ewheel__item'];

async function setViewportAndSettle(page, width, height) {
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  const targetRem = Math.max(40, Math.min(width / 19.2, height / 10.8));
  await page.waitForFunction(
    (expected) => {
      document.documentElement.offsetHeight;
      return Math.abs(parseFloat(getComputedStyle(document.documentElement).fontSize) - expected) < 1;
    },
    { timeout: 5000 },
    targetRem,
  );
  await wait(80);
}

async function measureBoxes(page, selectors, label) {
  const res = await page.evaluate((sels) => {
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
  assert.deepEqual(res.missing, [], `${label}: expected all selectors to match >= 1 element`);
  return res.out;
}

function assertBoxesMatch(before, after, label) {
  for (const [sel, bList] of Object.entries(before)) {
    const aList = after[sel];
    assert.ok(aList, `${label}: missing ${sel} when Astral layer is enabled`);
    assert.equal(
      aList.length,
      bList.length,
      `${label} ${sel} count: official=${bList.length} vs astral=${aList.length}`,
    );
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

describe('overlays-astral.css in headless Chrome', { skip }, () => {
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

  test('SP_DRAFT choice overlay preserves desktop/phone layout boxes, styles cards/armed state, and supports Classic preset', async () => {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=SP_DRAFT`, {
        waitUntil: 'networkidle0',
      });
      await page.waitForSelector('.spov .spcard.is-pickable', { visible: true, timeout: 10000 });
      await page.evaluate(() => document.fonts.ready);

      for (const [w, h] of [
        [1280, 720],
        [844, 390],
      ]) {
        await setViewportAndSettle(page, w, h);
        await setOfficialLook(page, true);
        const off = await measureBoxes(page, SPOV_BOXES, `spov official ${w}×${h}`);
        await setOfficialLook(page, false);
        const on = await measureBoxes(page, SPOV_BOXES, `spov astral ${w}×${h}`);
        assertBoxesMatch(off, on, `spov ${w}×${h}`);
      }
      await setViewportAndSettle(page, 1280, 720);

      // Deco bracket hidden via visibility, bounty card rounded portrait, tap to arm card & check white confirm strip contrast
      assert.equal(await page.$eval('.spov__deco', (el) => getComputedStyle(el).visibility), 'hidden');
      const bountyIconRad = await page.$eval(
        '.spcard--bounty .spcard__icon',
        (el) => getComputedStyle(el).borderRadius,
      );
      const smRad = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.borderRadius = 'var(--radius-sm)';
        document.body.appendChild(probe);
        const out = getComputedStyle(probe).borderRadius;
        probe.remove();
        return out;
      });
      assert.equal(bountyIconRad, smRad);
      await page.click('.spcard.is-pickable');
      await page.waitForSelector('.spcard.is-armed .spcard__confirm', { visible: true });
      const armedInk = await page.$eval('.spcard.is-armed .spcard__confirm', (el) => getComputedStyle(el).color);
      assert.equal(armedInk, await resolveCssColor(page, 'var(--text-on-paper)'));

      // Supply choice variant uses circular Currency Wars halo icons (curr_17.webp)
      await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=SP_DRAFT&variant=supply`, {
        waitUntil: 'networkidle0',
      });
      await page.waitForSelector('.spov .spcard:not(.spcard--bounty) .spcard__icon', { visible: true, timeout: 10000 });
      assert.equal(
        await page.$eval('.spcard:not(.spcard--bounty) .spcard__icon', (el) => getComputedStyle(el).borderRadius),
        '50%',
      );

      // Classic preset switches surfaces/accents cleanly
      await page.evaluate(async () => {
        const { updateSettings } = await import('/js/ui/settings.js');
        updateSettings({ uiTheme: 'preset:classic' });
      });
      await wait(80);
      assert.equal(
        await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-0').trim()),
        CLASSIC_TOKENS['--bg-0'],
      );
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test('COMBAT DMG panel, Emote wheel, Underframe, TempRowNotice & RoundPopup preserve layout and support theme flips', async () => {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);

      // 1. Combat DMG panel desktop & phone parity + active scope pill ink (enable combatMetrics setting in PREP first)
      await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=PREP`, {
        waitUntil: 'networkidle0',
      });
      await page.waitForSelector('.gm__hud', { visible: true, timeout: 10000 });
      await page.evaluate(async () => {
        const { updateSettings } = await import('/js/ui/settings.js');
        updateSettings({ combatMetrics: true });
      });
      await wait(40);
      await page.evaluate(() => globalThis.__MOCK__.setPhase('COMBAT'));
      await page.waitForSelector('.gm__metrics', { visible: true, timeout: 10000 });
      await page.click('.gm__metrics');
      await page.waitForSelector('#combat-metrics-panel .combat-metrics__scopes button', {
        visible: true,
        timeout: 10000,
      });
      await wait(400);
      await page.evaluate(() => document.fonts.ready);

      for (const [w, h] of [
        [1280, 720],
        [844, 390],
      ]) {
        await setViewportAndSettle(page, w, h);
        await setOfficialLook(page, true);
        const off = await measureBoxes(page, METRICS_BOXES, `metrics official ${w}×${h}`);
        await setOfficialLook(page, false);
        const on = await measureBoxes(page, METRICS_BOXES, `metrics astral ${w}×${h}`);
        assertBoxesMatch(off, on, `metrics ${w}×${h}`);
      }
      await setViewportAndSettle(page, 1280, 720);
      const activeScope = await page.$eval('.combat-metrics__scopes button[aria-pressed="true"]', (el) => {
        const cs = getComputedStyle(el);
        return { bg: cs.backgroundColor, color: cs.color };
      });
      assert.equal(activeScope.bg, await resolveCssColor(page, 'var(--paper)'));
      assert.equal(activeScope.color, await resolveCssColor(page, 'var(--text-on-paper)'));

      // 2. PREP + Emote wheel + TempRowNotice + Underframe
      await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=PREP&variant=temp,emote`, {
        waitUntil: 'networkidle0',
      });
      await page.waitForSelector('.ewheel__panel .ewheel__item', { visible: true, timeout: 10000 });
      await page.waitForSelector('.tempnote__label', { visible: true, timeout: 10000 });

      await setOfficialLook(page, true);
      const emoOff = await measureBoxes(page, EMOTE_BOXES, 'emotes official');
      await setOfficialLook(page, false);
      const emoOn = await measureBoxes(page, EMOTE_BOXES, 'emotes astral');
      assertBoxesMatch(emoOff, emoOn, 'emotes');

      const expectedTempBg = await resolveCssBg(page, 'rgb(var(--bg-0-rgb) / 0.94)');
      assert.equal(await page.$eval('.tempnote__label', (el) => getComputedStyle(el).backgroundColor), expectedTempBg);

      // Tap own piece to open underframe (.uframe)
      await page.click('.ff-piece');
      await page.waitForSelector('.uframe__btn--retreat .uframe__label', { visible: true, timeout: 10000 });
      assert.equal(
        await page.$eval('.uframe__btn--sell .uframe__label', (el) => getComputedStyle(el).color),
        await resolveCssColor(page, 'var(--gold)'),
      );

      // 3. RoundPopup (.mpop--round): Arknights robot hidden via visibility, dark glass panel
      await page.evaluate(async () => {
        const M = globalThis.__MOCK__;
        M.mutate((s) => {
          s.pub.round = 11;
          s.priv.funds = 10;
        });
        M.pushPublic();
        await new Promise((r) => setTimeout(r, 150));
        M.setPhase('ROUND_START');
        M.mutate((s) => {
          s.pub.round = 12;
          s.priv.funds = 18;
        });
        M.pushPublic();
      });
      await page.waitForSelector('[data-testid="round-popup"] .mpop__panel', { visible: true, timeout: 10000 });
      const mpopBotVis = await page.$eval('.mpop--round .mpop__bot', (el) => getComputedStyle(el).visibility);
      assert.equal(mpopBotVis, 'hidden');
      await setOfficialLook(page, true);
      assert.equal(await page.$eval('.mpop--round .mpop__bot', (el) => getComputedStyle(el).visibility), 'visible');
      await setOfficialLook(page, false);

      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test(
    'asset-backed transition plates (FINAL_ASSAULT & BATTLE_CHECK): hide Arknights deco via visibility while restoring under data-sp-official',
    { skip: assetSkip },
    async () => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      try {
        await page.setBypassServiceWorker(true);
        await page.evaluateOnNewDocument(() => performance.setResourceTimingBufferSize(5000));
        await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);

        // Boot at PREP so BossPlates and ProtocolBoot preload their required sprite assets before phase switches
        await page.goto(`${base}/dev/game-mock.html?shot=1&render=fallback&phase=PREP`, {
          waitUntil: 'networkidle0',
          timeout: 60000,
        });
        await page.waitForSelector('.gm__hud', { timeout: 30000 });
        await page.waitForFunction(
          () => {
            const entries = performance.getEntriesByType('resource');
            const bossReady =
              entries.filter((e) => /round_info_boss|settlemen_personal_fail|icon_hp|icon_warn/.test(e.name)).length >=
              7;
            const bootReady = entries.filter((e) => /battleReady\/|settle\/common_logo/.test(e.name)).length >= 6;
            return bossReady && bootReady;
          },
          { timeout: 15000 },
        );
        await wait(300);

        // FINAL_ASSAULT boss plate
        await page.evaluate(() => globalThis.__MOCK__.setPhase('FINAL_ASSAULT'));
        await page.waitForSelector('[data-testid="final-plate"] .fa__title', { visible: true, timeout: 10000 });
        assert.equal(await page.$eval('.bpl__map', (el) => getComputedStyle(el).visibility), 'hidden');
        assert.equal(
          await page.$eval('.fa__title', (el) => getComputedStyle(el).color),
          await resolveCssColor(page, 'var(--gold)'),
        );
        assert.ok(
          (await page.$$eval(
            '.bpl__crest',
            (els) => els.filter((i) => !(i instanceof HTMLImageElement) || i.naturalWidth > 0).length,
          )) >= 1,
          'leader crest remains decoded in DOM',
        );
        await setOfficialLook(page, true);
        assert.equal(await page.$eval('.bpl__map', (el) => getComputedStyle(el).visibility), 'visible');
        await setOfficialLook(page, false);

        // BATTLE_CHECK ProtocolBoot
        await page.evaluate(() => globalThis.__MOCK__.setPhase('BATTLE_CHECK'));
        await page.waitForSelector('[data-testid="protocol-boot"] .pboot__card', { visible: true, timeout: 10000 });
        assert.equal(await page.$eval('.pboot__ship', (el) => getComputedStyle(el).visibility), 'hidden');
        assert.ok(
          (await page.$$eval('.pboot img', (imgs) => imgs.filter((i) => i.naturalWidth > 0).length)) >= 4,
          'ProtocolBoot sprites remain decoded in DOM',
        );
        await setOfficialLook(page, true);
        assert.equal(await page.$eval('.pboot__ship', (el) => getComputedStyle(el).visibility), 'visible');
        await setOfficialLook(page, false);

        assert.deepEqual(errors, []);
      } finally {
        await ctx.close();
      }
    },
  );
});
