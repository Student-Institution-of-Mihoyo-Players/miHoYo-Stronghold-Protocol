// test/ui/prematch.browser.test.js — the Astral pre-match layer (public/css/screens/prematch-astral.css) as Chrome renders
// the dev mock's briefing (INFO_CHECK) and strategy draft (BAND_DRAFT), in both versions and on a phone:
// - with the layer switched off and on, every layout box keeps its place and size (containers, panels, cards, buttons,
//   bond targets: the layer only repaints);
// - the captions that carry something stay drawn (the bond status chip, the ready count, the draft tip); the decorative
//   ones are gone; Ready wears the light action face only while it can be pressed;
// - review of #15, under Astral, the Classic preset and a contrasting custom palette: a strategy card's availability,
//   selection, ownership, hover and keyboard focus each keep their meaning when they combine; the exit and Ready draw
//   their real computed faces (no leftover gradient) with readable ink in every state (pressable, ready, disabled, loading).
//
// Opt-in (starts Chrome): RENDER_E2E=1 node --test test/ui/prematch.browser.test.js
// Chrome path: $CHROME_PATH or the macOS default.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const enabled = process.env.RENDER_E2E === '1' && existsSync(CHROME);
const skip = enabled ? false : 'set RENDER_E2E=1 (needs Chrome)';

const SCREENS = [
  ['briefing (regulation)', 'version=regulation&phase=INFO_CHECK', '.brief', 1600, 900],
  ['briefing (covenant)', 'phase=INFO_CHECK', '.brief', 1600, 900],
  ['draft (regulation)', 'version=regulation&phase=BAND_DRAFT', '.draft__main', 1600, 900],
  ['briefing (phone)', 'version=regulation&phase=INFO_CHECK', '.brief', 844, 390],
  ['draft (phone)', 'version=regulation&phase=BAND_DRAFT', '.draft__main', 844, 390],
];

describe('the pre-match layer in headless Chrome', { skip }, () => {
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

  // a contrasting custom palette: warm accent, light red, near-white ink (each token with its channel twin, as the page
  // writes a theme's tokens: shared/plugins/theme.js tokenWrites)
  const CUSTOM = {
    '--accent-400': '#ffb347',
    '--accent-700': '#b45309',
    '--accent-800': '#5a2a06',
    '--accent-glow': '#ffd08a',
    '--red-premium': '#ff9aa8',
    '--text-hi': '#fff8ec',
    '--action': '#ffe0b0',
    '--text-on-action': '#2a1400',
    '--bg-0': '#120a04',
  };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');
  async function open(query, w, h, root, palette = 'astral') {
    // each page in its own fresh context: a preference one page stores (the Classic preset) never reaches the next
    const page = await (await browser.createBrowserContext()).newPage();
    await page.setViewport({ width: w, height: h });
    await page.goto(`http://127.0.0.1:${srv.port}/dev/game-mock.html?shot=1&${query}`, { waitUntil: 'load' });
    await page.waitForSelector(root, { timeout: 30000 });
    // the Classic preset through the app's own settings store (as the settings screen sets it; the mock applies no stored
    // theme at boot)
    if (palette === 'classic') {
      await page.evaluate(async () => {
        const { settingsStore } = await import('/js/ui/settings.js');
        settingsStore.set({ ...settingsStore.get(), uiTheme: 'preset:classic' });
      });
      await page.waitForFunction(
        () =>
          document.documentElement.getAttribute('data-sp-theme') === 'preset:classic' ||
          getComputedStyle(document.documentElement).getPropertyValue('--accent-400').trim() !== '#a9d8ff',
        { timeout: 10000 },
      );
    }
    if (palette === 'custom') {
      await page.evaluate(
        (tokens) => {
          for (const [k, [v, rgb]] of Object.entries(tokens)) {
            document.documentElement.style.setProperty(k, v);
            document.documentElement.style.setProperty(`${k}-rgb`, rgb);
          }
        },
        Object.fromEntries(Object.entries(CUSTOM).map(([k, v]) => [k, [v, hex(v)]])),
      );
    }
    // the screen's entry animations settle (they transform boxes while they run)
    await page.evaluate(() => {
      const s = document.createElement('style');
      s.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }';
      document.head.append(s);
    });
    await new Promise((r) => setTimeout(r, 1500));
    return page;
  }
  // the layout boxes that place the screen and its tap targets: containers, panels, cards, buttons, bond targets
  // (offsetLeft/Top/Width/Height: the layout box, which a paint-only transform does not change; text runs inside may
  // change width with a lighter weight, and the bond status chip fills what its head leaves, so neither is listed; nor
  // is .stephead__left, the header's content-sized title row: it narrows with the lighter title, and nothing follows it)
  const LAYOUT = [
    '.stephead',
    '.stephead__right',
    '.stephead__exit',
    '.stephead__exit .btn',
    '.brief__split',
    '.brief__scroll',
    '.brief__side',
    '.brief-sec',
    '.brief-h',
    '.brief-go',
    '.reg-loadout',
    '.brief-loadout',
    '.brief-reroll',
    '.brief-ready',
    '.bond',
    '.brief-bond',
    '.draft__main',
    '.draft-order',
    '.draft-order__rows',
    '.dorder',
    '.dorder__box',
    '.draft-grid',
    '.draft-grid__sec',
    '.dband',
    '.countdown',
  ];
  const boxes = (page, root) =>
    page.evaluate(
      (root, sels) =>
        sels.flatMap((s) =>
          [...document.querySelectorAll(`${root} ${s}, ${root}${s}`)].map((e, i) => {
            let x = 0,
              y = 0;
            for (let n = e; n; n = n.offsetParent) {
              x += n.offsetLeft;
              y += n.offsetTop;
            }
            return `${s}#${i} ${x},${y} ${e.offsetWidth}×${e.offsetHeight}`;
          }),
        ),
      root,
      LAYOUT,
    );
  const layer = (page, on) =>
    page.evaluate((on) => {
      const l = [...document.styleSheets].find((s) => (s.href || '').includes('prematch-astral.css'));
      l.disabled = !on;
    }, on);

  for (const [name, query, root, w, h] of SCREENS) {
    test(`${name}: every element keeps its box with the layer on`, async () => {
      const page = await open(query, w, h, root);
      await layer(page, false);
      const off = await boxes(page, root);
      await layer(page, true);
      const on = await boxes(page, root);
      assert.ok(off.length > 20, `reads the screen (${off.length} layout boxes)`);
      const moved = off.map((b, i) => (b === on[i] ? null : `${b}  →  ${on[i]}`)).filter(Boolean);
      assert.deepEqual(moved, []);
      await page.close();
    });
  }

  test('the captions that say something stay drawn; Ready wears the action face while it can be pressed', async () => {
    const page = await open('version=regulation&phase=INFO_CHECK', 1600, 900, '.brief');
    const shown = (sel) =>
      page.$$eval(
        sel,
        (els) =>
          els.length > 0 &&
          els.every((e) => {
            const cs = getComputedStyle(e);
            const r = e.getBoundingClientRect();
            return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0;
          }),
      );
    assert.equal(await shown('.reg-chip'), true, 'the bond status chip');
    assert.equal(await shown('.brief-ready__txt'), true, 'the ready count');
    assert.equal(await page.$eval('.stephead__micro', (e) => getComputedStyle(e).visibility), 'hidden');
    const go = await page.$eval('.brief-go', (e) => ({
      bg: getComputedStyle(e).backgroundColor,
      action: getComputedStyle(document.documentElement).getPropertyValue('--action').trim(),
    }));
    assert.match(
      go.bg,
      /rgb\(243, 245, 255\)|rgba\(243, 245, 255/,
      `Ready on the action face (${go.bg}; --action ${go.action})`,
    );
    // pressed: the ready face (game state) stays its own grey
    await page.$eval('.brief-go', (e) => e.classList.add('is-active'));
    const done = await page.$eval('.brief-go', (e) => getComputedStyle(e).backgroundColor);
    assert.notEqual(done, go.bg, 'the ready (pressed) face is not the action face');
    await page.close();
    const draft = await open('version=regulation&phase=BAND_DRAFT', 1600, 900, '.draft__main');
    assert.equal(
      await draft.$$eval('.draft-order__tip', (els) => els.every((e) => getComputedStyle(e).display !== 'none')),
      true,
      'the draft tip',
    );
    await draft.close();
  });

  /** A token's computed colour as "r, g, b" (the form box-shadow and outline serialise to). */
  const tokenRgb = (page, token) =>
    page.evaluate((token) => {
      const p = document.createElement('i');
      p.style.color = `var(${token})`;
      document.body.append(p);
      const c = getComputedStyle(p).color;
      p.remove();
      return c
        .match(/[\d.]+/g)
        .slice(0, 3)
        .join(', ');
    }, token);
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
  const rgbOf = (s) =>
    s
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map(Number);

  for (const palette of ['astral', 'classic', 'custom']) {
    test(`strategy cards keep every state's meaning when states combine (${palette})`, async () => {
      const page = await open('version=regulation&phase=BAND_DRAFT', 1600, 900, '.draft__main', palette);
      const accent = await tokenRgb(page, '--accent-400');
      const red = await tokenRgb(page, '--red-premium');
      const white = await tokenRgb(page, '--text-hi');
      if (palette === 'classic')
        assert.notEqual(accent, '169, 216, 255', "the Classic preset is on (not Astral's accent)");
      // one card per case, its state classes set as bandDraft.js sets them (taken = a teammate's pick; selected = shown in
      // the detail pane, a taken card included: it can be inspected; mine = your pick); hover by the mouse, focus by the keyboard
      const CASES = [
        ['free, hovered', [], { hover: true }, white],
        ['selected', ['is-sel'], {}, accent],
        ['selected, hovered', ['is-sel'], { hover: true }, accent],
        ['mine', ['is-mine'], {}, accent],
        ['mine and selected, hovered', ['is-mine', 'is-sel'], { hover: true }, accent],
        ['taken', ['is-taken'], {}, red],
        ['taken, hovered', ['is-taken'], { hover: true }, red],
        ['taken and selected (inspected)', ['is-taken', 'is-sel'], {}, red],
        ['taken and selected, hovered', ['is-taken', 'is-sel'], { hover: true }, red],
        ['taken and selected, focused', ['is-taken', 'is-sel'], { focus: true }, red],
        ['selected, focused', ['is-sel'], { focus: true }, accent],
      ];
      const failures = [];
      for (const [name, classes, how, ring] of CASES) {
        const id = await page.evaluate((classes) => {
          const cards = [...document.querySelectorAll('.dband')];
          const el = cards.find(
            (c) =>
              !c.classList.contains('is-taken') &&
              !c.classList.contains('is-sel') &&
              !c.classList.contains('is-mine') &&
              !c.dataset.probe,
          );
          el.dataset.probe = '1';
          el.classList.add(...classes);
          el.scrollIntoView({ block: 'center' });
          return el.dataset.band;
        }, classes);
        const sel = `.dband[data-band="${id}"]`;
        await page.mouse.move(1, 1);
        if (how.hover) await page.hover(sel);
        if (how.focus) {
          await page.$eval(sel, (e) => e.previousElementSibling?.focus?.() ?? document.body.focus());
          await page.keyboard.press('Tab');
        }
        await new Promise((r) => setTimeout(r, 250));
        const cs = await page.$eval(sel, (e) => ({
          shadow: getComputedStyle(e).boxShadow,
          outline: getComputedStyle(e).outlineStyle,
          focused: e.matches(':focus-visible'),
          brackets: getComputedStyle(e, '::before').content,
        }));
        if (!cs.shadow.startsWith(`rgb(${ring}`) && !cs.shadow.startsWith(`rgba(${ring}`))
          failures.push(`${name}: ring ${cs.shadow.slice(0, 40)} (want ${ring})`);
        if (classes.includes('is-sel') && cs.brackets === 'none')
          failures.push(`${name}: the selection brackets are gone`);
        if (how.focus && !(cs.focused && cs.outline === 'solid'))
          failures.push(`${name}: no focus outline (focused ${cs.focused}, outline ${cs.outline})`);
        if (!how.focus && cs.outline === 'solid') failures.push(`${name}: an outline without keyboard focus`);
        await page.$eval(sel, (e) => e.blur());
      }
      assert.deepEqual(failures, []);
      await page.close();
    });

    test(`the exit and Ready draw their real faces with readable ink, in every state (${palette})`, async () => {
      const page = await open('version=regulation&phase=INFO_CHECK', 1600, 900, '.brief', palette);
      const face = (sel) =>
        page.$eval(sel, (e) => {
          const cs = getComputedStyle(e);
          return { bg: cs.backgroundColor, image: cs.backgroundImage, fg: cs.color };
        });
      /** The darkest and brightest rendered pixels of a control with its ink made transparent. */
      const behind = async (sel) => {
        // the area the ink is drawn in: the label's text runs (or the icon, for an icon-only button), not the pill's
        // rounded corners, its outer ring or its end diamonds
        const rect = await page.$eval(sel, (el) => {
          const range = document.createRange();
          const rs = [];
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode())
            if (n.textContent.trim()) {
              range.selectNodeContents(n);
              rs.push(...range.getClientRects());
            }
          if (!rs.length) {
            const ic = el.querySelector('svg');
            if (ic) rs.push(ic.getBoundingClientRect());
          }
          const x0 = Math.min(...rs.map((r) => r.left));
          const y0 = Math.min(...rs.map((r) => r.top));
          const x1 = Math.max(...rs.map((r) => r.right));
          const y1 = Math.max(...rs.map((r) => r.bottom));
          el.style.setProperty('color', 'transparent', 'important');
          el.querySelectorAll('*').forEach((c) => c.style.setProperty('color', 'transparent', 'important'));
          return { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
        });
        const png = await page.screenshot({ clip: rect, encoding: 'base64' });
        await page.$eval(sel, (el) => {
          el.style.removeProperty('color');
          el.querySelectorAll('*').forEach((c) => c.style.removeProperty('color'));
        });
        return page.evaluate(async (data) => {
          const img = new Image();
          img.src = `data:image/png;base64,${data}`;
          await img.decode();
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          const x = c.getContext('2d');
          x.drawImage(img, 0, 0);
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
      };
      const worst = (fg, [lo, hi]) => Math.min(ratio(rgbOf(fg), lo), ratio(rgbOf(fg), hi));
      const failures = [];
      // the exit: no light gradient left on its dark face (briefing.css sets background-image itself), a readable glyph
      const exit = await face('.stephead__exit .btn--danger');
      if (exit.image !== 'none') failures.push(`exit: background-image ${exit.image.slice(0, 60)}`);
      const ex = worst(exit.fg, await behind('.stephead__exit .btn--danger'));
      if (ex < 4.5) failures.push(`exit glyph ${ex.toFixed(2)}:1`);
      // Ready in each state: pressable and loading → the action face (loading dimmed: components.css .btn--primary.is-loading);
      // ready (pressed) and disabled → their own faces; the ink readable on each
      const action = await tokenRgb(page, '--action');
      for (const [state, apply, need] of [
        ['pressable', () => {}, 4.5],
        ['ready', (e) => e.classList.add('is-active'), 4.5],
        [
          'disabled',
          (e) => {
            e.disabled = true;
          },
          3,
        ],
        ['loading', (e) => e.classList.add('is-loading'), 3],
      ]) {
        await page.$eval(
          '.brief-go',
          (e, s) => {
            e.classList.remove('is-active', 'is-loading');
            e.disabled = false;
            e.dataset.state = s;
          },
          state,
        );
        await page.$eval('.brief-go', apply);
        await new Promise((r) => setTimeout(r, 200));
        const f = await face('.brief-go');
        const onAction = f.bg.startsWith(`rgb(${action})`) || f.bg.startsWith(`rgba(${action}`);
        const wantsAction = state === 'pressable' || state === 'loading';
        if (wantsAction && !onAction) failures.push(`Ready ${state}: ${f.bg}, not the action face ${action}`);
        if (!wantsAction && onAction) failures.push(`Ready ${state}: took the action face`);
        const r = worst(f.fg, await behind('.brief-go'));
        if (r < need) failures.push(`Ready ${state}: ink ${r.toFixed(2)}:1`);
      }
      assert.deepEqual(failures, []);
      await page.close();
    });
  }
});
