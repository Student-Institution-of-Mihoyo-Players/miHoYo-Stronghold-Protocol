// SP_E2E=1 node --test test/ui/loadout-ops-export.e2e.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, hasChrome, startRealServer } from '../e2e/client.mjs';

const card = '.lo-card[data-chess="chess_char_1_01_a"]';
const io = '[data-testid="loadout-io-text"]';

test(
  'ordinary operator loadout exports and persists after import in a fresh browser',
  {
    skip: !(process.env.SP_E2E === '1' && hasChrome()) && 'set SP_E2E=1 (and have Chrome)',
    timeout: 90000,
  },
  async () => {
    const srv = await startRealServer();
    const P = (await import('puppeteer-core')).default;
    const clients = [];
    async function open(label) {
      const c = new Client(P, srv.base, label, { prefix: 'loadout-ops-export', w: 1280, h: 800 });
      clients.push(c);
      await c.open();
      await c.enter('调配回归');
      await c.click('.lobby-screen [data-testid="loadout-open"]');
      await c.page.waitForSelector('.lo-card');
      return c;
    }
    const saved = (c) =>
      c.page.evaluate(() => {
        const p = JSON.parse(localStorage.getItem('sp.pref.loadout') || '{}');
        return { byChar: p.byChar || {}, ops: p.ops || {} };
      });
    try {
      const source = await open('source');
      await source.click(`${card} .lo-q--skill[data-skill="0"]`);
      await source.page.click(`${card} [data-cult="potential"] [role="combobox"]`);
      await source.page.click(`${card} [data-cult="potential"] [role="option"][data-value="2"]`);
      const expected = await saved(source);
      await source.click('[data-testid="loadout-export"]');
      await source.page.waitForSelector(io);
      const text = await source.page.$eval(io, (e) => e.value);
      const payload = JSON.parse(text);
      assert.equal(payload.kind, 'stronghold.loadout');
      assert.equal(payload.v, 2);
      assert.equal(payload.count, 1);
      assert.deepEqual({ byChar: payload.byChar, ops: payload.ops }, expected);
      const target = await open('target');
      await target.click('[data-testid="loadout-import"]');
      await target.page.waitForSelector(io);
      await target.click(io);
      await target.page.keyboard.type(text);
      await target.click('[data-testid="loadout-io-apply"]');
      await target.page.waitForSelector(io, { hidden: true });
      assert.deepEqual(await saved(target), expected);
      await target.page.reload({ waitUntil: 'domcontentloaded' });
      await target.page.waitForSelector('.lobby-screen');
      assert.deepEqual(await saved(target), expected);
      await target.click('.lobby-screen [data-testid="loadout-open"]');
      await target.page.waitForSelector('.lo-card');
      await target.click('.lo-top__right button', '全部恢复默认');
      await target.click('.modal button', '恢复默认');
      await target.page.waitForSelector('.modal', { hidden: true });
      assert.deepEqual(await saved(target), { byChar: {}, ops: {} });
      assert.deepEqual(
        clients.flatMap((c) => c.problems).filter((p) => p.startsWith('pageerror:')),
        [],
      );
    } finally {
      for (const c of clients) await c.close();
      await srv.stop();
    }
  },
);
