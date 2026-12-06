// test/ui/match-panels.browser.test.js — the Astral match panels, banners and round result as Chrome renders them
// (public/css/screens/game-astral.css; the static side is test/ui/hud-astral.test.js). Review of #14:
// - the equipment section's EQUIP used/cap count stays visible while the fixed English captions go;
// - the round result's title and line stay readable over the rendered wash, with a white or a black battlefield under it;
// - a partial theme (one banner id, the perfect slice, a painted detail card) keeps its own look and only that one;
// - a long translated result stays inside a phone's width; a boss row keeps its orange while hovered.
// Markup is the components' own (ui/components.js ResultDialog / PhaseBanner, ui/detailPanel.js Section), placed on the
// dev mock page so every match stylesheet is loaded in page order.
//
// Opt-in (starts Chrome): RENDER_E2E=1 node --test test/ui/match-panels.browser.test.js
// Chrome path: $CHROME_PATH or the macOS default.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const enabled = process.env.RENDER_E2E === '1' && existsSync(CHROME);
const skip = enabled ? false : 'set RENDER_E2E=1 (needs Chrome)';

const RESULT = (
  title,
  sub,
  { tone = 'mint', perfect = false } = {},
) => `<div class="rdialog rdialog--${tone}" data-banner="battleEnd"${perfect ? ' data-perfect="1"' : ''} style="position:fixed">
  <div class="rdialog__box"><span class="rdialog__tick rdialog__tick--tl"></span><span class="rdialog__micro">BATTLE OVER</span>
  <div class="rdialog__row"><span class="chev rdialog__chev"></span><span class="rdialog__title">${title}</span></div>
  <span class="rdialog__sub">${sub}</span></div></div>`;
const BANNER = (
  id,
) => `<div class="pbanner pbanner--mint pbanner--inline"${id ? ` data-banner="${id}"` : ''}><div class="pbanner__band">
  <span class="chev pbanner__chev pbanner__chev--l"></span><div class="pbanner__text"><span class="pbanner__micro">PHASE</span>
  <span class="pbanner__title">休整期</span><span class="pbanner__sub">第 3 回合</span></div></div></div>`;
const SECTION = (cls, micro) =>
  `<section class="dsec ${cls}"><h4 class="dsec__title sw-sec__head"><span class="sw-sec__name"><i>[</i> 装备 <i>]</i></span><span class="micro">${micro}</span></h4></section>`;

describe('match panels in headless Chrome', { skip }, () => {
  let srv, browser;
  before(async () => {
    const puppeteer = (await import('puppeteer-core')).default;
    const { startServer } = await import('../../server/index.js');
    srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
  });
  after(async () => {
    await browser?.close();
    await srv?.close();
  });

  /** The mock page with every match sheet, emptied to a plain stage of `bg` under the test markup. */
  async function stage(markup, { w = 1600, h = 900, bg = '#000', html = {} } = {}) {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h });
    await page.goto(`http://127.0.0.1:${srv.port}/dev/game-mock.html?shot=1&version=regulation&phase=PREP`, {
      waitUntil: 'load',
    });
    await page.waitForFunction(
      () => [...document.styleSheets].some((s) => (s.href || '').includes('game-astral.css')),
      { timeout: 30000 },
    );
    await page.evaluate(
      (markup, bg, attrs) => {
        for (const a of [...document.documentElement.attributes])
          if (a.name.startsWith('data-sp-')) document.documentElement.removeAttribute(a.name);
        for (const [k, v] of Object.entries(attrs)) document.documentElement.setAttribute(k, v);
        const host = document.createElement('div');
        host.id = 'stage';
        host.style.cssText = `position:fixed;inset:0;z-index:2147483000;background:${bg};--t:calc(100px * var(--sp-ui, 1))`;
        host.innerHTML = markup;
        document.body.append(host);
        for (const el of host.querySelectorAll('*')) el.style.animation = 'none';
      },
      markup,
      bg,
      html,
    );
    await new Promise((r) => setTimeout(r, 300));
    return page;
  }
  const style = (page, sel, prop) => page.$eval(sel, (el, prop) => getComputedStyle(el)[prop], prop);

  /** The darkest and brightest rendered pixels behind an element: the page shot with that element's ink made transparent. */
  async function behind(page, sel) {
    const rect = await page.$eval(sel, (el) => {
      el.style.color = 'transparent';
      el.style.textShadow = 'none';
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const png = await page.screenshot({ clip: rect, encoding: 'base64' });
    const rgb = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0);
      // the extremes, not the mean: the wash peaks at its centre, and an ink must hold on its worst pixel
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let lo = null;
      let hi = null;
      for (let i = 0; i < d.length; i += 4) {
        const px = [d[i], d[i + 1], d[i + 2]];
        const l = px[0] * 0.2126 + px[1] * 0.7152 + px[2] * 0.0722;
        if (!lo || l < lo[0]) lo = [l, px];
        if (!hi || l > hi[0]) hi = [l, px];
      }
      return [lo[1], hi[1]];
    }, png);
    await page.$eval(sel, (el) => {
      el.style.color = '';
      el.style.textShadow = '';
    });
    return rgb;
  }
  const lum = (c) =>
    c
      .map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      })
      .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const worst = (ink, [lo, hi]) => Math.min(ratio(ink, lo), ratio(ink, hi));
  const rgbOf = (s) =>
    s
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map(Number);

  test('the equipment count stays, the fixed captions go', async () => {
    const page = await stage(
      `<div class="dpanel" style="position:relative;inset:auto;width:600px">${SECTION('dsec--equip', 'EQUIP 1/3')}${SECTION('dsec--skill', 'SKILL')}</div>`,
    );
    assert.notEqual(await style(page, '.dsec--equip .micro', 'display'), 'none', 'EQUIP 1/3 is drawn');
    assert.ok(await page.$eval('.dsec--equip .micro', (el) => el.getBoundingClientRect().width > 0));
    assert.equal(await style(page, '.dsec--skill .micro', 'display'), 'none');
    await page.close();
  });

  test('the result title and line stay readable over the rendered wash, on a white or a black battlefield', async () => {
    const failures = [];
    for (const bg of ['#fff', '#000']) {
      for (const tone of ['mint', 'orange', 'red']) {
        const page = await stage(RESULT('作战结束', '全员无伤！', { tone }), { bg });
        const t = worst(rgbOf(await style(page, '.rdialog__title', 'color')), await behind(page, '.rdialog__title'));
        const s = worst(rgbOf(await style(page, '.rdialog__sub', 'color')), await behind(page, '.rdialog__sub'));
        if (t < 3) failures.push(`${bg} ${tone} title ${t.toFixed(2)}`);
        if (s < 4.5) failures.push(`${bg} ${tone} line ${s.toFixed(2)}`);
        await page.close();
      }
    }
    assert.deepEqual(failures, []);
  });

  test('a partial theme keeps its own banner, perfect plate and detail card, and only those', async () => {
    let page = await stage(`${BANNER('rest')}${BANNER(null)}`, { html: { 'data-sp-banner': 'rest' } });
    assert.notEqual(
      await style(page, '.pbanner[data-banner="rest"] .pbanner__chev', 'display'),
      'none',
      'the themed rest banner keeps its own parts',
    );
    assert.equal(
      await style(page, '.pbanner:not([data-banner]) .pbanner__chev', 'display'),
      'none',
      'an unthemed banner stays Astral',
    );
    await page.close();

    page = await stage(
      `${RESULT('作战结束', '全员无伤！', { perfect: true })}<div id="plain">${RESULT('作战结束', '生命值减少 −3', { tone: 'red' })}</div>`,
      { html: { 'data-sp-slice': 'perfect' } },
    );
    assert.notEqual(
      await style(page, '.rdialog[data-perfect="1"] .rdialog__tick', 'display'),
      'none',
      'the sliced perfect plate keeps its frame',
    );
    assert.equal(await style(page, '#plain .rdialog__tick', 'display'), 'none', 'the plain result box stays Astral');
    await page.close();

    page = await stage(
      `<div class="dpanel" style="position:relative;inset:auto;width:600px">${SECTION('dsec--skill', 'SKILL')}</div>`,
      { html: { 'data-sp-slot': 'detail_panel' } },
    );
    assert.notEqual(
      await style(page, '.dsec__title .sw-sec__name i', 'display'),
      'none',
      'a painted detail card keeps its own section heads',
    );
    await page.close();
  });

  test('a long translated result stays inside a phone, clear of its safe areas', async () => {
    const page = await stage(
      RESULT(
        'Battle Over — Operation Concluded Successfully',
        'HP reduced by 3 because three enemies broke through the joint defense line',
      ),
      { w: 390, h: 844 },
    );
    // the rendered lines of text (the box's light sweep runs past its edge under overflow: hidden, so not scrollWidth)
    const box = await page.$eval('.rdialog__box', (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { left: r.left, right: r.right, pl: parseFloat(cs.paddingLeft), pr: parseFloat(cs.paddingRight) };
    });
    assert.ok(box.left <= 0.5 && box.right >= 389.5, `the wash spans the screen (${box.left}–${box.right})`);
    assert.ok(box.pl >= 16 && box.pr >= 16, `a side gutter (safe-area aware) for the text (${box.pl} / ${box.pr})`);
    for (const sel of ['.rdialog__title', '.rdialog__sub']) {
      const lines = await page.$eval(sel, (el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return [...r.getClientRects()].map((x) => [x.left, x.right]);
      });
      assert.ok(lines.length > 1, `${sel} wraps instead of running off`);
      for (const [l, r] of lines)
        assert.ok(
          l >= box.pl - 1 && r <= 390 - box.pr + 1,
          `${sel} line ${l.toFixed(0)}–${r.toFixed(0)} inside the gutters`,
        );
    }
    await page.close();
  });

  test('a boss row keeps its orange while hovered', async () => {
    const page = await stage(
      '<div class="edrawer" style="position:relative;inset:auto;transform:none"><button class="erow erow--boss" style="width:300px;height:60px">boss</button></div>',
    );
    await page.hover('.erow--boss');
    await new Promise((r) => setTimeout(r, 400));
    const [r, g, b] = rgbOf(await style(page, '.erow--boss', 'borderTopColor'));
    assert.ok(r > 200 && g < 170 && b < 120, `orange border on hover (rgb ${r} ${g} ${b})`);
    await page.close();
  });
});
