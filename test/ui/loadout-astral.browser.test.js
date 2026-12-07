// test/ui/loadout-astral.browser.test.js — the Astral data screens (public/css/screens/loadout-astral.css and
// stats-astral.css) as Chrome renders the real app: 干员调配 (the list, 干员持有, 自选编队, the card view and its drawer) and
// 统计数据 (its four tabs, with a played history), on a desktop and a phone:
// - with the two layers switched off and on, every control keeps its layout box (offset boxes: a transform only paints)
//   — the header's tabs excepted, whose lighter type is narrower (they are centred: nothing beside them moves);
// - in English, Japanese and Korean at 中 and 特大, a tab's label stays inside its tab and clear of the chosen one's diamonds,
//   a chip's and a tile's text inside its box;
// - the built-in look draws the sky, round tier-ringed portraits and the drawn tier marker; an official-art theme (a flip of
//   html[data-sp-official]) brings back the old look and the event's tier sprite.
// - (#29's review of fd2ff2f7) in the card view, with every picture failing to load: a portrait's initial and an alliance's
//   dot, measured in pixels, read on what is drawn behind them in both looks, with and without the layer's color-mix() rules;
//   and the card view's caption, its only title, stays shown while the other headers' captions (over tabs or a title) go.
//   (`noArt` bypasses the service worker: it fetches /assets/~hash/ itself, past the page's request interception.)
// - the chosen header tab's label 1.5 px clear of its pill's diamonds at every size; below 1200 px, where the layers widen
//   the tabs' padding for them, the strips still fit and stay clear of the header's sides.
// - (#29's audit) the name's tier band, measured in pixels, keeps the white name at 4.5:1 for all six tiers in the built-in
//   look and Classic, desktop and phone; the round portrait never clips the tier chip or the customized flag (a normal and
//   a customized operator, desktop and phone); and no element the base sheets colour by its own class is repainted by a
//   generic element rule of the layers (the cascade read in the page: a statistics difficulty keeps its colour; the time
//   and the chevron, which the base's own `.st-table td` already draws grey, stay that grey under the white cells).
//
// Opt-in (starts Chrome): RENDER_E2E=1 node --test test/ui/loadout-astral.browser.test.js

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const enabled = process.env.RENDER_E2E === '1' && existsSync(CHROME);
const skip = enabled ? false : 'set RENDER_E2E=1 (needs Chrome)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const LO = [
  '.lo-top',
  '.lo-top__right .btn',
  '.lo-chip',
  '.lo-select',
  '.lo-search',
  '.lo-toggle',
  '.lo-card',
  '.lo-card__art',
  '.lo-q',
  '.lo-cult .lo-select',
  '.lo-detail',
  '.lo-dhead',
  '.lo-dhead__name',
  '.lo-bond',
  '.lo-sec__head',
  '.lo-seg button',
  '.lo-skill',
  '.lo-mod',
  '.lo-minfo',
  '.lo-note',
  '.own-tier__head',
  '.own-card',
  '.own-card__ava',
  '.diy-slot',
  '.diy-slot__plus',
  '.lo-op__card',
  '.lo-op__pick',
  '.lo-op__bond',
  '.lo-bbar__tier',
  '.lo-assist',
  '.lo-quickbtn',
  '.lo-tbtn',
  '.lo-info',
  '.lo-drawer__close',
];
const ST = [
  '.st-top',
  '.st-top__right .btn',
  '.st-note',
  '.dpick__opt',
  '.st-card',
  '.st-modegrid',
  '.st-titlehex',
  '.st-record-heading',
  '.st-record',
  '.st-top-bond',
  '.st-top-strategy',
  '.st-table',
  '.st-table tr',
  '.st-sum',
  '.st-achievement',
];
const openLoadout = (p) => p.click('[data-testid=loadout-open]');
const openStats = async (p) => {
  await p.evaluate(() =>
    [...document.querySelectorAll('.hub-ach, .hub-plate--ach')].find((e) => e.getBoundingClientRect().width).click(),
  );
  await p.waitForSelector('.achv__more', { visible: true });
  await wait(400);
  await p.click('.achv__more');
  await p.waitForSelector('.st-tab', { visible: true });
};
const VIEWS = {
  list: async (p) => {
    await openLoadout(p);
    await p.waitForSelector('.lo-card', { visible: true });
  },
  roster: async (p) => {
    await openLoadout(p);
    await p.waitForSelector('.lo-tab[data-tab=ownership]');
    await p.click('.lo-tab[data-tab=ownership]');
    await p.waitForSelector('.own-card', { visible: true });
  },
  diy: async (p) => {
    await openLoadout(p);
    await p.waitForSelector('.lo-tab[data-tab=diy]');
    await p.click('.lo-tab[data-tab=diy]');
    await p.waitForSelector('.diy-slot', { visible: true });
  },
  deck: async (p) => {
    await openLoadout(p);
    await p.waitForSelector('[data-testid=loadout-view-deck]', { visible: true });
    await p.click('[data-testid=loadout-view-deck]');
    await p.waitForSelector('.lo-op__pick', { visible: true });
  },
  drawer: async (p) => {
    await VIEWS.deck(p);
    await wait(300);
    await p.click('.lo-op__pick');
    await p.waitForSelector('.lo-drawer', { visible: true });
  },
  ...Object.fromEntries(
    [0, 1, 2, 3].map((i) => [
      `stats-${i}`,
      async (p) => {
        await openStats(p);
        if (i) await (await p.$$('.st-tab'))[i].click();
      },
    ]),
  ),
};

describe("the data screens' layers in headless Chrome", { skip }, () => {
  let srv, browser, records;
  before(async () => {
    const puppeteer = (await import('puppeteer-core')).default;
    const { startServer } = await import('../../server/index.js');
    srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
    // a played history (as test/ui/stats.e2e.test.js seeds it), so every statistics tab has its records
    const { buildRecord, STATS_VERSION } = await import('../../public/js/ui/stats.js');
    const fix = JSON.parse(readFileSync(join(ROOT, 'test/fixtures/stats-results.json'), 'utf8'));
    const bands = Object.keys(JSON.parse(readFileSync(join(ROOT, 'data/bands.json'), 'utf8')));
    const recs = [];
    for (let i = 0; i < 12; i++) {
      const res = JSON.parse(JSON.stringify(fix[['solo-normal', 'coop4-hard', 'coop4-abyss'][i % 3]]));
      const solo = i % 3 === 0;
      const diff = ['FUNNY', 'NORMAL', 'HARD', 'ABYSS'][i % 4];
      const win = i % 5 < 2;
      Object.assign(res, {
        seed: 1000 + i,
        difficulty: diff,
        modeId: `mode_${solo ? 'single' : 'multi'}_${diff.toLowerCase()}`,
        victory: win,
        reason: win ? 'victory' : 'defeat',
        roundsPassed: win ? 14 : 6,
      });
      Object.assign(
        res.players.find((p) => p.playerId === 'p_0'),
        { bandId: bands[i % 7], victory: win, alive: win, roundsPassed: res.roundsPassed },
      );
      recs.unshift(buildRecord(res, { myId: 'p_0', roomMode: solo ? 'solo' : 'coop', now: Date.now() - i * 3600e3 }));
    }
    records = JSON.stringify({ v: STATS_VERSION, records: recs.sort((a, b) => b.t - a.t) });
  });
  after(async () => {
    await browser?.close();
    await srv?.close();
  });

  /** The lobby (盟约, a played history) in a fresh context at a viewport, language and 文字大小. */
  const lobby = async ({
    w = 1600,
    h = 900,
    mobile = false,
    lang = 'en',
    size = null,
    classic = false,
    loadout = null,
    noArt = false,
  } = {}) => {
    const page = await (await browser.createBrowserContext()).newPage();
    await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile });
    // (`noArt`: every picture fails to load, as on a machine without the art: the fallbacks are what is drawn)
    if (noArt) {
      // (past the service worker too: once it controls a page it fetches /assets/~hash/ itself, a request the page's
      // interception never sees, so the picture would load and its fallback never be drawn)
      await page.setBypassServiceWorker(true);
      await page.setRequestInterception(true);
      page.on('request', (r) =>
        r.resourceType() === 'image' && !r.url().startsWith('data:') ? r.abort() : r.continue(),
      );
    }
    await page.evaluateOnNewDocument(
      (size, stats, classic, loadout) => {
        try {
          if (size || classic)
            localStorage.setItem(
              'sp.pref.settings',
              JSON.stringify({
                ...(size ? { textSize: size } : {}),
                ...(classic ? { uiTheme: 'preset:classic' } : {}),
              }),
            );
          localStorage.setItem('sp.pref.lobby.version', JSON.stringify('act2autochess'));
          localStorage.setItem('sp.pref.stats', stats);
          if (loadout) localStorage.setItem('sp.pref.loadout', loadout);
        } catch {
          /* none */
        }
      },
      size,
      records,
      classic,
      loadout,
    );
    await page.goto(`http://127.0.0.1:${srv.port}/?lang=${lang}`, { waitUntil: 'load' });
    await page.waitForSelector('.title-login input', { timeout: 30000 });
    await page.evaluate(() => {
      const s = document.createElement('style');
      s.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }';
      document.head.append(s);
    });
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Escape');
      await wait(200);
    }
    await page.click('.title-login input');
    await page.keyboard.type('Doctor');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.lobby-hub', { timeout: 30000 });
    await wait(1200);
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Escape');
      await wait(200);
    }
    return page;
  };
  const settle = async (page) => {
    await page.evaluate(() => document.fonts.ready);
    await wait(900);
  };
  /** Layout boxes (offsets: a transform only paints), the first 40 shown of each selector. */
  const boxes = (page, sels) =>
    page.evaluate(
      (sels) =>
        sels.flatMap((s) =>
          [...document.querySelectorAll(s)]
            .filter((e) => e.getBoundingClientRect().width)
            .slice(0, 40)
            .map((e, i) => {
              let x = 0,
                y = 0;
              for (let n = e; n; n = n.offsetParent) {
                x += n.offsetLeft;
                y += n.offsetTop;
              }
              return `${s}#${i} ${x},${y} ${e.offsetWidth}×${e.offsetHeight}`;
            }),
        ),
      sels,
    );
  const layers = (page, on) =>
    page.evaluate((on) => {
      for (const s of document.styleSheets) if (/\/(loadout|stats)-astral\.css/.test(s.href || '')) s.disabled = !on;
    }, on);

  for (const [w, h, mobile] of [
    [1600, 900, false],
    [844, 390, true],
  ]) {
    test(`${w}×${h}: every view keeps its controls' layout boxes with the layers on`, async () => {
      const problems = [];
      for (const [name, go] of Object.entries(VIEWS)) {
        const page = await lobby({ w, h, mobile });
        await go(page);
        await settle(page);
        const sels = name.startsWith('stats') ? ST : LO;
        await layers(page, false);
        await wait(300);
        const off = await boxes(page, sels);
        await layers(page, true);
        await wait(300);
        const on = await boxes(page, sels);
        assert.ok(
          off.length >= 8 && off.length === on.length,
          `${name}: reads the view (${off.length} / ${on.length})`,
        );
        off.forEach((b, i) => {
          if (b !== on[i]) problems.push(`${name}: ${b} → ${on[i]}`);
        });
        await page.close();
      }
      assert.deepEqual(problems, []);
    });
  }

  /** In the page: labels inside their boxes; the chosen tab's label clear of its diamonds (.02rem out, .07rem wide). */
  const FIT = () => {
    const out = [];
    const text = (el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      const q = [...r.getClientRects()].filter((x) => x.width > 0);
      return q.length ? { l: Math.min(...q.map((x) => x.left)), r: Math.max(...q.map((x) => x.right)) } : null;
    };
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const inside = (label, el, box, pad = 0) => {
      const t = text(el);
      if (!t) return;
      const b = box.getBoundingClientRect();
      if (t.l < b.left + pad - 1 || t.r > b.right - pad + 1)
        out.push(
          `${label} ${el.textContent.trim().slice(0, 30)}: text ${t.l.toFixed(0)}–${t.r.toFixed(0)} in ${(b.left + pad).toFixed(0)}–${(b.right - pad).toFixed(0)}`,
        );
    };
    for (const tab of document.querySelectorAll('.lo-tab, .st-tab')) {
      inside('tab', tab, tab);
      // the chosen pill's diamonds end .09rem in from its edge: its label (and icon) at least 1.5 px clear of them, no
      // tolerance (with 1 px of it, a label 0.4 px into a diamond at 844×390 passed)
      if (!tab.classList.contains('is-on')) continue;
      const t = text(tab);
      const b = tab.getBoundingClientRect();
      const d = 0.09 * rem + 1.5;
      if (t && (t.l < b.left + d || t.r > b.right - d))
        out.push(
          `the chosen tab ${tab.textContent.trim().slice(0, 30)}: ${(t.l - b.left).toFixed(1)} / ${(b.right - t.r).toFixed(1)} px from its edges, under ${d.toFixed(1)}`,
        );
    }
    for (const c of document.querySelectorAll('.lo-chip')) if (c.getBoundingClientRect().width) inside('chip', c, c);
    for (const c of document.querySelectorAll('.st-card'))
      for (const k of c.querySelectorAll('.st-card__num, .st-card__label')) inside('tile', k, c);
    for (const t of document.querySelectorAll('.lo-bbar__tier')) inside('tier', t, t);
    return out;
  };
  for (const [w, h, mobile] of [
    [1600, 900, false],
    [1280, 720, false],
    [844, 390, true],
  ]) {
    test(`${w}×${h}: in English, Japanese and Korean at 中 and 特大 the labels stay in their tabs, chips and tiles`, async () => {
      const problems = [];
      for (const lang of ['en', 'ja', 'ko']) {
        for (const size of ['md', 'xl']) {
          for (const [name, go] of [
            ['list', VIEWS.list],
            ['deck', VIEWS.deck],
            ['stats', VIEWS['stats-0']],
          ]) {
            const page = await lobby({ w, h, mobile, lang, size });
            await go(page);
            await settle(page);
            // the three loadout tabs all on screen: each one chosen in turn for the diamonds' room
            if (name === 'list') {
              for (const tab of ['ownership', 'diy', 'loadout']) {
                await page.click(`.lo-tab[data-tab=${tab}]`);
                await wait(300);
                for (const p of await page.evaluate(FIT)) problems.push(`${lang} ${size} ${tab}: ${p}`);
              }
            } else for (const p of await page.evaluate(FIT)) problems.push(`${lang} ${size} ${name}: ${p}`);
            await page.close();
          }
        }
      }
      assert.deepEqual([...new Set(problems)], []);
    });
  }

  // below 1200 px the layers widen the tabs' padding for the diamonds (the base's .08rem is less than they take), a few px a
  // tab: the strip is centred in the header, so it still fits where it fitted and stays clear of the header's two sides
  // where it was, and every tab keeps the diamonds' room (measured in the labels test above at 844×390 too)
  for (const [w, h, mobile] of [
    [1199, 700, false],
    [1024, 600, false],
    [844, 390, true],
  ]) {
    test(`${w}×${h}: below 1200 px the wider tabs still fit their strip and stay clear of the header's sides (en / ja / ko, 中 and 特大)`, async () => {
      const problems = [];
      const grown = [];
      let seen = 0;
      const strip = (page) =>
        page.evaluate(() => {
          const s = [...document.querySelectorAll('.lo-tabs, .st-tabs')].find((e) => e.getBoundingClientRect().width);
          const top = s.closest('.lo-top, .st-top');
          const r = s.getBoundingClientRect();
          const side = (k) =>
            [...top.querySelectorAll(`:scope [class$="-top__${k}"]`)]
              .map((e) => e.getBoundingClientRect())
              .filter((b) => b.width);
          return {
            fits: s.scrollWidth <= s.clientWidth + 1,
            widths: [...s.children].map((c) => c.offsetWidth),
            clearL: Math.min(...side('left').map((b) => r.left - b.right)),
            clearR: Math.min(...side('right').map((b) => b.left - r.right)),
          };
        });
      for (const lang of ['en', 'ja', 'ko']) {
        for (const size of ['md', 'xl']) {
          for (const [name, go] of [
            ['list', VIEWS.list],
            ['stats', VIEWS['stats-0']],
          ]) {
            const page = await lobby({ w, h, mobile, lang, size });
            await go(page);
            await settle(page);
            await layers(page, false);
            await wait(300);
            const off = await strip(page);
            await layers(page, true);
            await wait(300);
            const on = await strip(page);
            const at = `${lang} ${size} ${name}`;
            assert.equal(on.widths.length, off.widths.length, `${at}: reads the strip`);
            assert.ok(
              [off.clearL, off.clearR, on.clearL, on.clearR].every(Number.isFinite),
              `${at}: reads the header's two sides`,
            );
            seen += on.widths.length;
            grown.push(Math.max(...on.widths.map((x, i) => x - off.widths[i])));
            if (off.fits && !on.fits) problems.push(`${at}: the strip scrolls`);
            if (off.clearL >= 0 && on.clearL < 0)
              problems.push(`${at}: the strip runs into the header's left side (${on.clearL.toFixed(1)} px)`);
            if (off.clearR >= 0 && on.clearR < 0)
              problems.push(`${at}: the strip runs into the header's right side (${on.clearR.toFixed(1)} px)`);
            await page.close();
          }
        }
      }
      assert.equal(seen, 42); // 干员调配's three tabs and 统计数据's four, in three languages at two sizes
      assert.ok(Math.max(...grown) <= 8, `a tab grows a few px at most: ${Math.max(...grown)}`);
      assert.deepEqual(problems, []);
    });
  }

  test('the built-in look: the sky, round tier-ringed portraits, the drawn tier marker; an official-art theme brings back the old look and the sprite', async () => {
    const page = await lobby();
    await VIEWS.list(page);
    await settle(page);
    const look = () =>
      page.evaluate(() => ({
        sky: getComputedStyle(document.querySelector('.lo__bg')).backgroundImage,
        ring: getComputedStyle(document.querySelector('.lo-card__art')).borderTopLeftRadius,
      }));
    const built = await look();
    // the sky (polygon lines and specks), not the old survey grid of 1px lines every .6rem
    assert.match(built.sky, /gradient/);
    assert.doesNotMatch(built.sky, /rgba\(124, 196, 255, 0\.035\) 1px/, 'no survey grid');
    assert.equal(built.ring, '50%');
    await page.evaluate(() => document.documentElement.setAttribute('data-sp-official', ''));
    await wait(400);
    const off = await look();
    assert.notEqual(off.sky, built.sky, 'the original backdrop under an official-art theme');
    assert.notEqual(off.ring, '50%');
    await page.evaluate(() => document.documentElement.removeAttribute('data-sp-official'));
    await wait(300);
    await page.click('[data-testid=loadout-view-deck]');
    await page.waitForSelector('.lo-tmark', { visible: true });
    await wait(500);
    const marker = () =>
      page.evaluate(() => ({
        sprite: !!document.querySelector('.lo-tmark img.lo-tmark__art'),
        drawn: !!document.querySelector('.lo-tmark .lo-tmark__css'),
      }));
    assert.deepEqual(await marker(), { sprite: false, drawn: true }, 'the drawn marker in the built-in look');
    await page.evaluate(() => document.documentElement.setAttribute('data-sp-official', ''));
    await wait(800);
    const official = await marker();
    // (the sprite needs the art pack; without it the drawn marker stays either way)
    const hasArt = await page.evaluate(async () => {
      const r = await fetch('/assets.json').catch(() => null);
      const j = r && r.ok ? await r.json() : {};
      return !!j.ui?.['shopLevelSprite/shop_level_tag_1'];
    });
    if (hasArt) assert.equal(official.sprite, true, "the event's sprite under an official-art theme");
    await page.close();
  });

  /** The brightest pixel of the name's band (its glyphs and shadow hidden) against the name's colour. */
  const bandContrast = async (page) => {
    const info = await page.evaluate(() => {
      const n = document.querySelector('.lo-dhead__name');
      const r = n.getBoundingClientRect();
      const ink = getComputedStyle(n).color;
      n.style.color = 'transparent';
      n.style.textShadow = 'none';
      return { ink, x: r.left, y: r.top, w: r.width, h: r.height, fs: parseFloat(getComputedStyle(n).fontSize) };
    });
    await wait(100);
    const png = await page.screenshot({
      clip: { x: info.x, y: info.y, width: Math.max(1, info.w), height: Math.max(1, info.h) },
      encoding: 'base64',
    });
    return page.evaluate(
      async (png, info) => {
        const n = document.querySelector('.lo-dhead__name');
        n.style.color = '';
        n.style.textShadow = '';
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        const g = cv.getContext('2d');
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, img.width, img.height).data;
        const L = (r, gg, b) =>
          [r, gg, b]
            .map((c) => {
              const s = c / 255;
              return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            })
            .reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
        let max = 0;
        for (let i = 0; i < d.length; i += 4) max = Math.max(max, L(d[i], d[i + 1], d[i + 2]));
        const li = L(...info.ink.match(/\d+/g).slice(0, 3).map(Number));
        return { ratio: (Math.max(li, max) + 0.05) / (Math.min(li, max) + 0.05), fs: info.fs };
      },
      png,
      info,
    );
  };
  for (const [w, h, mobile] of [
    [1600, 900, false],
    [844, 390, true],
  ]) {
    test(`${w}×${h}: the name's tier band keeps the white name at 4.5:1 for every tier, built-in look and Classic (measured)`, async () => {
      const problems = [];
      const seen = [];
      for (const classic of [false, true]) {
        const page = await lobby({ w, h, mobile, classic });
        await VIEWS.list(page);
        await settle(page);
        const byTier = await page.evaluate(() => {
          const m = {};
          for (const c of document.querySelectorAll('.lo-card')) {
            const t = /lo-card--t(\d)/.exec(c.className)?.[1];
            if (t && !m[t]) m[t] = c.dataset.chess;
          }
          return m;
        });
        assert.deepEqual(Object.keys(byTier).sort(), ['1', '2', '3', '4', '5', '6'], 'an operator of every tier');
        for (const [tier, id] of Object.entries(byTier)) {
          await page.evaluate((id) => {
            const c = document.querySelector(`.lo-card[data-chess="${id}"] .lo-card__pick`);
            c.scrollIntoView({ block: 'center' });
            c.click();
          }, id);
          await page.waitForFunction(
            (t) =>
              document.querySelector('.lo-dhead')?.dataset.tier === t &&
              document.querySelector('.lo-dhead__name')?.getBoundingClientRect().width > 0,
            {},
            tier,
          );
          await wait(250);
          const { ratio, fs } = await bandContrast(page);
          seen.push(`${classic ? 'classic' : 'astral'} t${tier} ${ratio.toFixed(2)} @${fs.toFixed(0)}px`);
          if (ratio < 4.5)
            problems.push(
              `${classic ? 'Classic' : 'built-in'} tier ${tier}: ${ratio.toFixed(2)}:1 (${fs.toFixed(0)} px)`,
            );
          if (mobile) {
            await page.click('.lo-detail-back');
            await page.waitForSelector('.lo-card', { visible: true });
            await wait(200);
          }
        }
        await page.close();
      }
      assert.equal(seen.length, 12, seen.join(' · '));
      assert.deepEqual(problems, []);
    });
  }

  /** In the page: each indicator visible and not cut by a clipping box up to its row (rounded corners as ellipses). */
  const CLIPPED = (sel) => {
    const out = [];
    const radius = (v, size) => (v.endsWith('%') ? (parseFloat(v) / 100) * size : parseFloat(v)) || 0;
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility !== 'visible' || Number(cs.opacity) === 0 || cs.display === 'none') {
        out.push(`${sel}: hidden`);
        continue;
      }
      const pts = [
        [r.left + 1, r.top + 1],
        [r.right - 1, r.top + 1],
        [r.left + 1, r.bottom - 1],
        [r.right - 1, r.bottom - 1],
      ];
      for (let a = el.parentElement; a; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
          const b = a.getBoundingClientRect();
          const bl = parseFloat(s.borderLeftWidth),
            bt = parseFloat(s.borderTopWidth),
            br = parseFloat(s.borderRightWidth),
            bb = parseFloat(s.borderBottomWidth);
          const box = { l: b.left + bl, t: b.top + bt, r: b.right - br, b: b.bottom - bb };
          const corner = (v, bx, by) => [Math.max(0, radius(v, b.width) - bx), Math.max(0, radius(v, b.height) - by)];
          const cr = {
            tl: corner(s.borderTopLeftRadius, bl, bt),
            tr: corner(s.borderTopRightRadius, br, bt),
            bl: corner(s.borderBottomLeftRadius, bl, bb),
            br: corner(s.borderBottomRightRadius, br, bb),
          };
          const inEll = (px, py, cx, cy, [rx, ry]) => !rx || !ry || ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1;
          for (const [px, py] of pts) {
            let ok = px >= box.l && px <= box.r && py >= box.t && py <= box.b;
            if (ok && px < box.l + cr.tl[0] && py < box.t + cr.tl[1])
              ok = inEll(px, py, box.l + cr.tl[0], box.t + cr.tl[1], cr.tl);
            if (ok && px > box.r - cr.tr[0] && py < box.t + cr.tr[1])
              ok = inEll(px, py, box.r - cr.tr[0], box.t + cr.tr[1], cr.tr);
            if (ok && px < box.l + cr.bl[0] && py > box.b - cr.bl[1])
              ok = inEll(px, py, box.l + cr.bl[0], box.b - cr.bl[1], cr.bl);
            if (ok && px > box.r - cr.br[0] && py > box.b - cr.br[1])
              ok = inEll(px, py, box.r - cr.br[0], box.b - cr.br[1], cr.br);
            if (!ok) {
              out.push(
                `${sel} (${el.closest('[data-chess]')?.dataset.chess}): corner ${px.toFixed(0)},${py.toFixed(0)} cut by ${a.className || a.tagName}`,
              );
              break;
            }
          }
        }
        if (a.matches('.lo-card')) break;
      }
    }
    return out;
  };
  for (const [w, h, mobile] of [
    [1600, 900, false],
    [844, 390, true],
  ]) {
    test(`${w}×${h}: the round portrait clips neither the tier chip nor the customized flag (a normal and a customized operator)`, async () => {
      // 刺玫 customized (潜能 1), as test/ui/loadout.e2e.test.js changes her; every other row normal
      const loadout = JSON.stringify({ v: 2, byChar: {}, ops: { char_494_vendla: { potential: 1 } }, entries: {} });
      const page = await lobby({ w, h, mobile, loadout });
      await VIEWS.list(page);
      await settle(page);
      await page.evaluate(() =>
        document.querySelector('.lo-card[data-chess="chess_char_1_06_a"]')?.scrollIntoView({ block: 'center' }),
      );
      await wait(300);
      const rows = await page.evaluate(() => ({
        changed: [...document.querySelectorAll('.lo-card.is-changed')].map((c) => c.dataset.chess),
        normal: document.querySelectorAll('.lo-card:not(.is-changed) .lo-card__tier').length,
        flags: document.querySelectorAll('.lo-card__flag').length,
        ring: getComputedStyle(document.querySelector('.lo-card__art')).borderTopLeftRadius,
      }));
      assert.deepEqual(rows.changed, ['chess_char_1_06_a'], 'a customized operator');
      assert.ok(rows.normal >= 5 && rows.flags === 1, `normal rows and the flag (${JSON.stringify(rows)})`);
      assert.equal(rows.ring, '50%', 'the portrait is round');
      const problems = [
        ...(await page.evaluate(CLIPPED, '.lo-card__tier')),
        ...(await page.evaluate(CLIPPED, '.lo-card__flag')),
      ];
      // the old way (the frame clipping round) is caught: the check is not blind
      await page.evaluate(() => {
        const s = document.createElement('style');
        s.id = 'probe';
        s.textContent = 'html:not([data-sp-official]) .lo .lo-card__art { overflow: hidden; }';
        document.head.append(s);
      });
      const before = await page.evaluate(CLIPPED, '.lo-card__tier');
      await page.evaluate(() => document.getElementById('probe').remove());
      assert.ok(before.length > 0, 'a frame clipping round would cut the chip');
      assert.deepEqual(problems, []);
      await page.close();
    });
  }

  /** In the page: elements the base sheets colour by their own class whose colour a generic element rule of the two layers
   *  takes over (the gate's specificity): the cascade's winner, read from the page's stylesheets, with the layers and without. */
  const CASCADE = () => {
    const PROPS = [
      'color',
      'background-color',
      'background-image',
      'border-top-color',
      'border-right-color',
      'border-bottom-color',
      'border-left-color',
      'box-shadow',
    ];
    const top = (sel) => {
      const out = [];
      let d = 0,
        s = 0;
      for (let i = 0; i < sel.length; i++) {
        const c = sel[i];
        if (c === '(') d++;
        else if (c === ')') d--;
        else if (c === ',' && !d) {
          out.push(sel.slice(s, i).trim());
          s = i + 1;
        }
      }
      out.push(sel.slice(s).trim());
      return out;
    };
    const close = (sel, i) => {
      for (let d = 0; i < sel.length; i++) {
        if (sel[i] === '(') d++;
        else if (sel[i] === ')' && !--d) return i;
      }
      return sel.length;
    };
    const ident = (sel, i) => {
      while (i < sel.length && /[\w-]|\\/.test(sel[i])) i += sel[i] === '\\' ? 2 : 1;
      return i;
    };
    const cmp = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    const spec = (sel) => {
      const n = [0, 0, 0];
      for (let i = 0; i < sel.length;) {
        const c = sel[i];
        if (c === '#') {
          n[0]++;
          i = ident(sel, i + 1);
        } else if (c === '.') {
          n[1]++;
          i = ident(sel, i + 1);
        } else if (c === '[') {
          n[1]++;
          i = sel.indexOf(']', i) + 1;
        } else if (c === ':') {
          if (sel[i + 1] === ':') {
            n[2]++;
            i = ident(sel, i + 2);
            if (sel[i] === '(') i = close(sel, i) + 1;
            continue;
          }
          const s = i + 1;
          i = ident(sel, s);
          const name = sel.slice(s, i).toLowerCase();
          if (sel[i] === '(') {
            const e = close(sel, i);
            const inner = sel.slice(i + 1, e);
            i = e + 1;
            if (name === 'where') continue;
            if (['not', 'is', 'has', 'matches'].includes(name)) {
              const best = top(inner).map(spec).sort(cmp).pop();
              n[0] += best[0];
              n[1] += best[1];
              n[2] += best[2];
            } else n[1]++;
          } else if (['before', 'after', 'first-line', 'first-letter'].includes(name)) n[2]++;
          else n[1]++;
        } else if (/[a-zA-Z]/.test(c)) {
          n[2]++;
          i = ident(sel, i);
        } else i++;
      }
      return n;
    };
    const lastCompound = (sel) => {
      let i = 0;
      for (let k = 0, d = 0; k < sel.length; k++) {
        if (sel[k] === '(') d++;
        else if (sel[k] === ')') d--;
        else if (!d && /[ >+~]/.test(sel[k])) i = k + 1;
      }
      return sel.slice(i);
    };
    const classesOf = (cmpd) => cmpd.replace(/:[\w-]+\([^)]*\)/g, '').match(/\.[\w-]+/g) || [];
    const rules = [];
    let order = 0;
    const walk = (list, own) => {
      for (const r of list) {
        if (r instanceof CSSStyleRule) {
          const props = PROPS.filter((p) => r.style.getPropertyValue(p));
          if (props.length)
            for (const sel of top(r.selectorText))
              if (!sel.includes('::'))
                rules.push({
                  sel,
                  own,
                  style: r.style,
                  props,
                  order: order++,
                  spec: spec(sel),
                  need: classesOf(lastCompound(sel)).map((x) => x.slice(1)),
                });
        } else if (r instanceof CSSMediaRule) {
          if (matchMedia(r.media.mediaText).matches) walk(r.cssRules, own);
        } else if (r instanceof CSSSupportsRule) {
          if (CSS.supports(r.conditionText)) walk(r.cssRules, own);
        } else if (r.cssRules) walk(r.cssRules, own);
      }
    };
    for (const sh of document.styleSheets) {
      if (sh.disabled) continue;
      let list;
      try {
        list = sh.cssRules;
      } catch {
        continue;
      }
      walk(list, /\/(loadout|stats)-astral\.css/.test(sh.href || ''));
    }
    const winner = (el, prop, withOwn) => {
      let best = null;
      for (const r of rules) {
        if ((!withOwn && r.own) || !r.props.includes(prop) || r.need.some((c) => !el.classList.contains(c))) continue;
        let ok = false;
        try {
          ok = el.matches(r.sel);
        } catch {
          /* an unknown pseudo-class */
        }
        if (!ok) continue;
        const imp = r.style.getPropertyPriority(prop) === 'important' ? 1 : 0;
        if (!best || imp - best.imp || cmp(r.spec, best.spec) || r.order - best.order) {
          const better =
            !best ||
            imp > best.imp ||
            (imp === best.imp && (cmp(r.spec, best.spec) > 0 || (!cmp(r.spec, best.spec) && r.order > best.order)));
          if (better) best = { ...r, imp };
        }
      }
      return best;
    };
    const out = [];
    for (const L of rules.filter(
      (r) => r.own && !r.need.length && /^[a-z]/i.test(lastCompound(r.sel)) && !/[[#:]/.test(lastCompound(r.sel)),
    )) {
      for (const el of document.querySelectorAll(L.sel)) {
        if (
          !el.classList.length ||
          !el.getClientRects().length ||
          (el.style.length && L.props.some((p) => el.style.getPropertyValue(p)))
        )
          continue;
        for (const prop of L.props) {
          const w = winner(el, prop, true);
          if (w?.order !== L.order) continue;
          const base = winner(el, prop, false);
          if (base && classesOf(lastCompound(base.sel)).some((c) => el.classList.contains(c.slice(1))))
            out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} { ${prop} }: ${base.sel} → ${L.sel}`);
        }
      }
    }
    return [...new Set(out)];
  };
  test('no element the base sheets colour by its own class is repainted by a generic element rule; the statistics cells keep their colours', async () => {
    const problems = [];
    for (const [name, go] of Object.entries(VIEWS)) {
      const page = await lobby();
      await go(page);
      await settle(page);
      for (const p of await page.evaluate(CASCADE)) problems.push(`${name}: ${p}`);
      if (name === 'stats-0' || name === 'stats-3') {
        const cells = await page.evaluate(() => {
          const as = (v, within) => {
            const e = document.createElement('i');
            e.style.color = v;
            within.append(e);
            const c = getComputedStyle(e).color;
            e.remove();
            return c;
          };
          const row = (sel, want) =>
            [...document.querySelectorAll(sel)].map((td) => ({
              sel,
              got: getComputedStyle(td).color,
              want: as(want(td), td.parentElement),
            }));
          return [
            ...row(
              '.st-table td.st-diff',
              (td) =>
                `color-mix(in srgb, ${td.style.getPropertyValue('--d-color') || 'var(--text-md)'} 60%, var(--text-hi))`,
            ),
            ...row('.st-table td.st-t', () => 'var(--text-md)'),
            ...row('.st-table td.st-go', () => 'var(--text-md)'),
            ...row('.st-table td:not([class])', () => 'var(--text-hi)'),
          ];
        });
        const kinds = new Set(cells.map((c) => c.sel));
        assert.ok(
          name === 'stats-0'
            ? kinds.has('.st-table td.st-diff')
            : kinds.has('.st-table td.st-t') && kinds.has('.st-table td.st-go'),
          `${name}: reads its cells (${[...kinds]})`,
        );
        for (const c of cells) if (c.got !== c.want) problems.push(`${name}: ${c.sel} ${c.got} (want ${c.want})`);
        if (name === 'stats-0' && new Set(cells.filter((c) => c.sel.includes('st-diff')).map((c) => c.got)).size < 3)
          problems.push(`${name}: the difficulties share one colour`);
      }
      await page.close();
    }
    assert.deepEqual(problems, []);
  });

  /** In the page: every element of a tier variant the sheets state (`.x--tN { --tc }`) resolves `--tc` to tier N, and each
   *  list row's ring is drawn in it — [] when so; with the count read. */
  const TIERS = () => {
    const variants = new Set();
    const walk = (list) => {
      for (const r of list) {
        if (r instanceof CSSStyleRule) {
          for (const m of r.selectorText.matchAll(/\.([\w-]+--t[1-6])(?![\w-])/g))
            if (r.style.getPropertyValue('--tc')) variants.add(m[1]);
        } else if (r.cssRules) walk(r.cssRules);
      }
    };
    for (const sh of document.styleSheets) {
      try {
        walk(sh.cssRules);
      } catch {
        /* cross-origin */
      }
    }
    const as = (v, within) => {
      const e = document.createElement('i');
      e.style.color = v;
      within.append(e);
      const c = getComputedStyle(e).color;
      e.remove();
      return c;
    };
    const out = [];
    let n = 0;
    for (const k of variants) {
      const t = k.slice(-1);
      for (const el of document.querySelectorAll(`.${k}`)) {
        if (!el.getClientRects().length) continue;
        n++;
        const got = as('var(--tc)', el);
        const want = as(`var(--tier-${t})`, el);
        if (got !== want) out.push(`.${k} (${el.dataset.chess || el.className}): --tc ${got}, tier ${t} is ${want}`);
        const art = el.matches('.lo-card') && el.querySelector('.lo-card__art');
        if (art && getComputedStyle(art).borderTopColor !== want)
          out.push(`.${k} ring ${getComputedStyle(art).borderTopColor}, tier ${t} is ${want}`);
      }
    }
    return { out, n, kinds: [...variants].length };
  };
  for (const [w, h, mobile] of [
    [1600, 900, false],
    [844, 390, true],
  ]) {
    test(`${w}×${h}: every operator's portrait rings in its own tier (no base default left over), built-in look and Classic`, async () => {
      const problems = [];
      const seen = [];
      for (const classic of [false, true]) {
        for (const name of ['list', 'roster', 'diy', 'deck']) {
          const page = await lobby({ w, h, mobile, classic });
          await VIEWS[name](page);
          await settle(page);
          const { out, n, kinds } = await page.evaluate(TIERS);
          seen.push(`${classic ? 'classic' : 'astral'} ${name} ${n}`);
          assert.ok(kinds >= 6 && n > 0, `${name}: reads the tier variants (${kinds} kinds, ${n} shown)`);
          for (const p of out) problems.push(`${classic ? 'Classic' : 'built-in'} ${name}: ${p}`);
          if (name === 'list') {
            const rings = await page.evaluate(
              () =>
                new Set([...document.querySelectorAll('.lo-card__art')].map((a) => getComputedStyle(a).borderTopColor))
                  .size,
            );
            if (rings < 6)
              problems.push(`${classic ? 'Classic' : 'built-in'} list: ${rings} ring colours for six tiers`);
          }
          await page.close();
        }
      }
      assert.deepEqual(problems, [], seen.join(' · '));
    });
  }

  /** The brightest pixel behind a difficulty's name (its glyphs hidden) against the name's colour, for each name shown. */
  const diffContrast = async (page, hover) => {
    const out = [];
    const n = await page.evaluate(() => document.querySelectorAll('.st-table td.st-diff').length);
    for (let i = 0; i < n; i++) {
      const at = await page.evaluate((i) => {
        const td = document.querySelectorAll('.st-table td.st-diff')[i];
        td.scrollIntoView({ block: 'center', behavior: 'instant' });
        const r = td.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }, i);
      await wait(200);
      if (hover) {
        await page.mouse.move(at.x, at.y);
        await wait(200);
      } else {
        await page.mouse.move(1, 1);
        await wait(100);
      }
      const info = await page.evaluate((i) => {
        const td = document.querySelectorAll('.st-table td.st-diff')[i];
        const rg = document.createRange();
        rg.selectNodeContents(td);
        const r = rg.getBoundingClientRect();
        const ink = getComputedStyle(td).color;
        td.style.color = 'transparent';
        td.style.textShadow = 'none';
        return {
          ink,
          name: td.textContent.trim(),
          x: r.left,
          y: r.top,
          w: r.width,
          h: r.height,
          fs: parseFloat(getComputedStyle(td).fontSize),
          hovered: td.parentElement.matches(':hover'),
        };
      }, i);
      await wait(100);
      const png = await page.screenshot({
        clip: { x: info.x, y: info.y, width: Math.max(1, info.w), height: Math.max(1, info.h) },
        captureBeyondViewport: false,
        encoding: 'base64',
      });
      const ratio = await page.evaluate(
        async (png, info, i) => {
          const td = document.querySelectorAll('.st-table td.st-diff')[i];
          td.style.color = '';
          td.style.textShadow = '';
          const img = new Image();
          img.src = `data:image/png;base64,${png}`;
          await img.decode();
          const cv = document.createElement('canvas');
          cv.width = img.width;
          cv.height = img.height;
          const g = cv.getContext('2d');
          g.drawImage(img, 0, 0);
          const d = g.getImageData(0, 0, img.width, img.height).data;
          const L = (r, gg, b) =>
            [r, gg, b]
              .map((c) => {
                const s = c / 255;
                return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
              })
              .reduce((a, x, k) => a + x * [0.2126, 0.7152, 0.0722][k], 0);
          let max = 0;
          for (let k = 0; k < d.length; k += 4) max = Math.max(max, L(d[k], d[k + 1], d[k + 2]));
          // (a color-mix() computes to `color(srgb r g b)` in 0–1)
          const ch = info.ink
            .match(/[\d.]+/g)
            .slice(0, 3)
            .map(Number);
          const li = L(...(/^color\(srgb/.test(info.ink) ? ch.map((c) => c * 255) : ch));
          return (Math.max(li, max) + 0.05) / (Math.min(li, max) + 0.05);
        },
        png,
        info,
        i,
      );
      out.push({ ...info, ratio });
    }
    return out;
  };
  for (const [w, h, mobile] of [
    [1600, 900, false],
    [844, 390, true],
  ]) {
    test(`${w}×${h}: every difficulty's name reads at 4.5:1 on its row, at rest and hovered, built-in look and Classic, with and without color-mix() (measured)`, async (t) => {
      const problems = [];
      const seen = [];
      for (const classic of [false, true]) {
        for (const mix of [true, false]) {
          const page = await lobby({ w, h, mobile, classic });
          await VIEWS['stats-0'](page);
          await settle(page);
          // (without color-mix(): Safari before 16.2 — the layer's @supports blocks taken out, the cell's own --d-ink drawn)
          if (!mix) {
            await dropColorMix(page, 'stats-astral');
            await wait(200);
          }
          const look = `${classic ? 'Classic' : 'built-in'}${mix ? '' : ' without color-mix()'}`;
          for (const hover of [false, true]) {
            const cells = await diffContrast(page, hover);
            assert.equal(cells.length, 4, 'the four difficulties of the played history');
            if (hover)
              assert.ok(
                cells.every((c) => c.hovered),
                'the row is hovered',
              );
            assert.equal(new Set(cells.map((c) => c.ink)).size, 4, 'four colours');
            for (const c of cells) {
              seen.push(`${look}${hover ? ' hover' : ''} ${c.name} ${c.ratio.toFixed(2)}`);
              if (c.ratio < 4.5)
                problems.push(
                  `${look}${hover ? ' hovered' : ''} ${c.name} ${c.ink}: ${c.ratio.toFixed(2)}:1 (${c.fs.toFixed(0)} px)`,
                );
            }
          }
          await page.close();
        }
      }
      assert.equal(seen.length, 32, seen.join(' · '));
      t.diagnostic(seen.join(' · '));
      assert.deepEqual(problems, [], seen.join(' · '));
    });
  }

  /** The lowest contrast of an element's ink against the pixels drawn behind it: `text` hides its glyphs (the ink is its
   *  colour), `mark` hides the element itself (the ink is its fill); its box, 1px in from each edge, is shot. */
  const behind = async (page, sel, mode) => {
    const info = await page.evaluate(
      (sel, mode) => {
        const el = document.querySelector(sel);
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const ink = mode === 'text' ? cs.color : cs.backgroundColor;
        if (mode === 'text') {
          el.style.color = 'transparent';
          el.style.textShadow = 'none';
        } else el.style.visibility = 'hidden';
        return { ink, x: r.left + 1, y: r.top + 1, w: r.width - 2, h: r.height - 2 };
      },
      sel,
      mode,
    );
    await wait(150);
    const png = await page.screenshot({
      clip: { x: info.x, y: info.y, width: Math.max(1, info.w), height: Math.max(1, info.h) },
      captureBeyondViewport: false,
      encoding: 'base64',
    });
    return page.evaluate(
      async (png, info, sel) => {
        const el = document.querySelector(sel);
        el.style.color = '';
        el.style.textShadow = '';
        el.style.visibility = '';
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        const g = cv.getContext('2d');
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, img.width, img.height).data;
        const L = (r, gg, b) =>
          [r, gg, b]
            .map((c) => {
              const s = c / 255;
              return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            })
            .reduce((a, x, k) => a + x * [0.2126, 0.7152, 0.0722][k], 0);
        const ch = info.ink
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number);
        const li = L(...(/^color\(srgb/.test(info.ink) ? ch.map((c) => c * 255) : ch));
        let min = Infinity;
        for (let k = 0; k < d.length; k += 4) {
          const lp = L(d[k], d[k + 1], d[k + 2]);
          min = Math.min(min, (Math.max(li, lp) + 0.05) / (Math.min(li, lp) + 0.05));
        }
        return min;
      },
      png,
      info,
      sel,
    );
  };
  /** A browser without color-mix(): the layer's @supports blocks taken out of the page. */
  const dropColorMix = (page, sheet = 'loadout-astral') =>
    page.evaluate((sheet) => {
      for (const s of document.styleSheets) {
        if (!(s.href || '').endsWith(`/${sheet}.css`)) continue;
        for (let i = s.cssRules.length - 1; i >= 0; i--) if (s.cssRules[i] instanceof CSSSupportsRule) s.deleteRule(i);
      }
    }, sheet);
  for (const [w, h, mobile] of [
    [1600, 900, false],
    [844, 390, true],
  ]) {
    test(`${w}×${h}: the card view without its pictures — every tier's initial (4.5:1) and an alliance's dot (3:1) read, both looks, with and without color-mix()`, async (t) => {
      const problems = [];
      const seen = [];
      for (const classic of [false, true]) {
        for (const mix of [true, false]) {
          const page = await lobby({ w, h, mobile, classic, noArt: true });
          await VIEWS.deck(page);
          await settle(page);
          if (!mix) {
            await dropColorMix(page);
            await wait(200);
          }
          const look = `${classic ? 'Classic' : 'built-in'}${mix ? '' : ' without color-mix()'}`;
          for (let t = 1; t <= 6; t++) {
            const sel = `.lo-op--t${t}:not(.lo-op--diy) .lo-op__glyph`;
            // (the pictures load lazily: a card's request, and so its fallback, comes once it is on screen)
            await page.evaluate(
              (t) =>
                document
                  .querySelector(`.lo-op--t${t}:not(.lo-op--diy) .lo-op__pick`)
                  ?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }),
              t,
            );
            await page.waitForSelector(sel, { visible: true, timeout: 5000 }).catch(() => null);
            assert.ok(await page.$(sel), `${look}: tier ${t}'s card draws its initial`);
            const r = await behind(page, sel, 'text');
            seen.push(`${look} t${t} ${r.toFixed(2)}`);
            if (r < 4.5) problems.push(`${look} tier ${t}'s initial: ${r.toFixed(2)}:1`);
          }
          const dot = '.lo-op:not(.lo-op--diy) .lo-op__bond .lo-bond__dot';
          assert.ok(await page.$(dot), `${look}: an alliance badge draws its dot`);
          const r = await behind(page, dot, 'mark');
          seen.push(`${look} dot ${r.toFixed(2)}`);
          if (r < 3) problems.push(`${look} an alliance's dot: ${r.toFixed(2)}:1`);
          await page.close();
        }
      }
      assert.equal(seen.length, 28, seen.join(' · '));
      t.diagnostic(seen.join(' · '));
      assert.deepEqual(problems, [], seen.join(' · '));
    });
  }

  test('the card view keeps its caption, its only title, readable on the sky (4.5:1, both looks); the headers over tabs or a title hide theirs (desktop)', async (t) => {
    const caption = (page) =>
      page.evaluate(() => {
        const m = document.querySelector('.lo-top__center > .micro');
        const r = m.getBoundingClientRect();
        return {
          text: m.textContent.trim(),
          shown: getComputedStyle(m).visibility === 'visible' && r.width > 0 && r.height > 0,
        };
      });
    const seen = [];
    for (const classic of [false, true]) {
      const look = classic ? 'Classic' : 'built-in';
      const page = await lobby({ classic });
      await VIEWS.list(page);
      await settle(page);
      assert.deepEqual(
        await caption(page),
        { text: 'OPERATOR LOADOUT', shown: false },
        `${look}: over the tabs, decoration`,
      );
      await page.click('[data-testid=loadout-view-deck]');
      await page.waitForSelector('.lo-op__pick', { visible: true });
      await settle(page);
      assert.deepEqual(
        await caption(page),
        { text: 'OPERATOR LOADOUT', shown: true },
        `${look}: the card view's title`,
      );
      // without the note under it (locked, 快速配置 closed) it is all the header's middle says; small type: 4.5:1
      await page.evaluate(() => document.querySelector('.lo-top__note')?.remove());
      await wait(100);
      assert.deepEqual(await caption(page), { text: 'OPERATOR LOADOUT', shown: true }, `${look}: alone`);
      const r = await behind(page, '.lo-top__center > .micro', 'text');
      seen.push(`${look} ${r.toFixed(2)}`);
      assert.ok(r >= 4.5, `${look}: the caption ${r.toFixed(2)}:1`);
      // the card view's 干员持有: its <h2> is the title, the caption decoration again
      await page.click('[data-testid=loadout-ownership]');
      await page.waitForSelector('.lo-top__title', { visible: true });
      await settle(page);
      assert.deepEqual(
        await caption(page),
        { text: 'OPERATOR ROSTER', shown: false },
        `${look}: over a title, decoration`,
      );
      await page.close();
    }
    assert.equal(seen.length, 2, seen.join(' · '));
    t.diagnostic(seen.join(' · '));
  });
});
