// Run on a local test server only. Never print or persist a Studio key.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { manifest, json } from './check-plugin-impact.mjs';

const { values, positionals: ids } = parseArgs({ allowPositionals: true, options: { room: { type: 'boolean' } } });
assert(ids.length, 'Pass at least one HSR plugin ID');
const operators = ids.map((id) => {
  const m = manifest(id);
  assert(id.startsWith('hsr-') && m.operators?.length, 'Expected an HSR character plugin');
  const op = [json('plugins/' + id + '/' + m.operators[0])].flat()[0];
  assert(op.charId?.startsWith('char_x_'), 'Expected a compact plugin operator');
  return { id, char: op.charId, chess: op.charId.replace(/^char_/, 'chess_') + '_a' };
});
const local = (file) => import(pathToFileURL(resolve(file)).href);
process.env.SP_PLUGIN_SCRIPTS = 'sandbox';
process.env.SP_STUDIO = 'local';
process.env.SP_TEST_MODE = '1';
process.env.CHROME_PATH ||= process.platform === 'linux' ? '/usr/bin/google-chrome' : '';
const { startServer } = await local('server/index.js');
const { Client, CHROME, sleep } = await local('test/e2e/client.mjs');
const out = resolve(
  '.work/hsr-smoke',
  ids.join('+'),
  (values.room ? 'room-' : 'studio-') + Date.now() + '-' + process.pid,
);
mkdirSync(out, { recursive: true });
console.log(out);
const report = { trials: [], errors: [] };
const shot = (page, name) => page.screenshot({ path: resolve(out, name + '.png'), fullPage: true });
const timeout = 45000;

async function studio(srv) {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    for (const { id, chess } of operators) {
      const page = await browser.newPage();
      await page.setViewport({ width: 1440, height: 960 });
      page.on('pageerror', (e) => report.errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') report.errors.push(m.text());
      });
      const url = new URL(srv.studio.pageUrl(srv.url));
      url.searchParams.set('plugin', id);
      await page.goto(url.href, { waitUntil: 'networkidle2' });
      await page.waitForSelector('[data-tab="trial"]');
      await page.click('[data-tab="trial"]');
      for (const scene of ['dummy', 'wave']) {
        await page.waitForSelector('.st-trial-options select');
        await page.select('.st-trial-options select', scene);
        if (scene === 'wave') await page.waitForSelector('.st-trial-options option[value="act1autochess_01"]');
        await page.evaluate(() => {
          globalThis.__studio.trial = null;
        });
        await page.click('[data-testid="run-trial"]');
        await page.waitForFunction(() => globalThis.__studio.trial, { timeout });
        const result = await page.evaluate(() => {
          const { ok, plugin: p } = globalThis.__studio.trial;
          return {
            ok,
            units: p.units,
            events: p.events,
            damage: p.damage,
            errors: p.errors,
            frames: p.frames.length,
            chessIds: p.spec.players.flatMap((player) => player.units.map((u) => u.chessId)),
          };
        });
        report.trials.push({ id, scene, ...result });
        assert(result.ok && result.frames > 1 && result.chessIds.includes(chess), JSON.stringify(result));
        assert.deepEqual(result.errors, []);
        if (scene === 'wave') assert(result.events.spawn > 0, 'Wave spawned no enemies');
        await page.waitForFunction(
          () => document.querySelectorAll('[data-testid="trial-replay"][data-ready="true"] canvas').length >= 2,
          { timeout },
        );
        await sleep(1500);
        await shot(page, id + '-' + scene);
        console.log(id, scene, result.events);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

async function room(srv) {
  const version = 'act3autochess@V3_1';
  const chrome = {
    launch: (options) =>
      puppeteer.launch({
        ...options,
        args: [...options.args.filter((a) => a !== '--no-sandbox'), '--enable-unsafe-swiftshader'],
      }),
  };
  const c = new Client(chrome, srv.url, 'HSR', { lobbyVersion: version });
  const req = async (type, body = {}) => {
    console.log(type, body.cmd ?? '');
    const response = await c.page.evaluate((t, b) => globalThis.__SP__.net.request(t, b), type, body);
    if (response?.error || response?.ok === false || response?.t === 'error' || response?.t === 'err')
      throw Error(type + ' ' + JSON.stringify(response));
  };
  const command = (cmd, args) => req('g.test', { cmd, args });
  const state = () => c.page.evaluate(() => globalThis.__SP__.store.get().match.private);
  try {
    await c.open();
    await c.enter('试战');
    await req('room.create', { mode: 'solo', difficulty: 'NORMAL', test: true, version, soloUnlimited: true });
    await c.page.waitForSelector('.room-screen');
    await req('room.setPlugins', { plugins: ['currency-protocol', ...ids].map((id) => ({ id })) });
    await c.page.waitForFunction(
      (keys) =>
        globalThis.__SP_CONTENT__.state().status === 'ready' &&
        keys.every((key) => globalThis.__SP__.data.lookup('chess', key)),
      { timeout },
      operators.map((o) => o.chess),
    );
    await c.page.waitForSelector('.rs-go:not(:disabled)', { visible: true });
    report.cards = {};
    await c.click('.room-screen [data-testid="loadout-open"]');
    await c.page.waitForSelector('.lo [data-chess]');
    for (const { id, chess } of operators) {
      const card = await c.page.$('.lo [data-chess="' + chess + '"]');
      report.cards[id] = { loadout: !!card };
      if (!card) continue;
      await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await card.evaluate((el) => el.querySelector('.lo-card__pick, .lo-op__card')?.click());
      await sleep(350);
      await shot(c.page, id + '-loadout');
    }
    await c.click('.lo-back');
    await c.page.waitForSelector('.lo', { hidden: true });
    for (const { id, char } of operators) {
      await c.click('[data-testid="seat-card-pick"]');
      await c.page.waitForSelector('[data-testid="card-picker"]');
      const pick = await c.page.$('.cardpick__op[data-char="' + char + '"]');
      report.cards[id].room = !!pick;
      if (pick) await pick.click();
      else await c.page.keyboard.press('Escape');
      await c.page.waitForSelector('[data-testid="card-picker"]', { hidden: true });
      await sleep(500);
      await shot(c.page, id + '-room');
    }
    await req('room.start');
    await c.waitFor((s) => s.phase === 'INFO_CHECK', 'briefing');
    await req('g.infoReady');
    await c.waitFor((s) => s.phase === 'BAND_DRAFT', 'draft');
    await req('g.band', { bandId: 'band_amiya' });
    await c.waitFor((s) => s.phase === 'PREP', 'prep');
    await command('funds', { amount: 1000 });
    const layout = (await state()).shop.layout;
    const slots = await c.page.evaluate(
      ({ layout, keys }) => {
        const { data } = globalThis.__SP__;
        const item = Object.keys(data.get('items'))[0];
        return [
          ...Array.from({ length: layout.chess }, (_, i) => ({ kind: 'chess', id: keys[i % keys.length] })),
          ...Array.from({ length: layout.item }, () => ({ kind: 'item', id: item })),
        ];
      },
      { layout, keys: operators.map((o) => o.chess) },
    );
    await command('shop', { slots });
    await req('g.refresh');
    await c.page.waitForFunction(
      (key) => globalThis.__SP__.store.get().match.private.shop.slots.some((s) => s?.id === key),
      { timeout },
      operators[0].chess,
    );
    await sleep(500);
    await shot(c.page, 'shop');
    for (const [nth, { id }] of operators.entries()) {
      assert(nth < layout.chess, 'Run smaller groups to see all shop cards');
      await c.click('.shopbar__cards .scard:not(.scard--sold)', null, { nth });
      await c.page.waitForSelector('.dpanel');
      await sleep(250);
      await shot(c.page, id + '-detail');
      await c.page.keyboard.press('Escape');
      await c.page.waitForSelector('.dpanel', { hidden: true });
    }
    const expected = [];
    for (const { chess } of operators) {
      await command('chess', { id: chess });
      await c.page.waitForFunction(
        (id) => globalThis.__SP__.store.get().match.private.hand.some((p) => p?.id === id),
        { timeout },
        chess,
      );
      const { uid } = (await state()).hand.find((p) => p?.id === chess);
      const tile = await c.freeTileFor(uid);
      assert(tile, 'No legal tile for ' + chess);
      const styles = await c.page.evaluate((id) => {
        const { data } = globalThis.__SP__;
        return data
          .lookup('chess', id)
          .garrisonIds?.map((g) => data.lookup('garrisons', g)?.bbStr?.deploy_bonds)
          .find(Boolean)
          ?.split(',');
      }, chess);
      if (styles?.length) {
        await sleep(350);
        await c.drag(await c.piecePoint(uid), await c.tilePoint(tile.row, tile.col));
        await c.page.waitForSelector('.fwheel__dia', { timeout: 5000 });
        await c.swipe('RIGHT');
        await c.page.waitForSelector('.modal__body button', { timeout: 5000 });
        const buttons = await c.page.$$('.modal__body button');
        assert.equal(buttons.length, styles.length);
        await shot(c.page, 'style-' + chess);
        await buttons.at(-1).click();
      } else await req('g.move', { uid, to: { area: 'board', row: tile.row, col: tile.col }, dir: 'RIGHT' });
      await c.page.waitForFunction(
        (uid) => globalThis.__SP__.store.get().match.private.board.some((p) => p.uid === uid),
        { timeout: 5000 },
        uid,
      );
      if (styles?.length) assert.equal((await state()).board.find((p) => p.uid === uid).deployBond, styles.at(-1));
      expected.push(chess);
      const token = (await state()).hand.find((p) => p?.kind === 'token' && p.ownerUid === uid);
      if (token) {
        const spot = await c.freeTileFor(token.uid);
        assert(spot, 'No legal summon tile for ' + token.id);
        await req('g.move', { uid: token.uid, to: { area: 'board', row: spot.row, col: spot.col }, dir: 'RIGHT' });
        await c.page.waitForFunction(
          (uid) => globalThis.__SP__.store.get().match.private.board.some((p) => p.uid === uid),
          { timeout: 5000 },
          token.uid,
        );
        expected.push(token.id);
      }
    }
    await shot(c.page, 'prep');
    report.board = (await state()).board.map(({ id, deployBond }) => ({ id, deployBond }));
    for (const op of operators)
      assert(
        report.board.some((p) => p.id === op.chess),
        op.chess,
      );
    await req('g.ready', { ready: true });
    await c.waitFor((s) => s.phase === 'COMBAT', 'combat');
    report.combat = await c.page
      .waitForFunction(
        (keys) => {
          const entry = [...(globalThis.__SP_RUNNER__?._entries.values() ?? [])].find((e) => e.own && e.battle);
          if (!entry) return false;
          const units = entry.battle.fieldMeta().units;
          if (!keys.every((k) => units.some((u) => u.defId === k)) || !units.some((u) => u.kind === 'enemy'))
            return false;
          return { deployed: units.map((u) => u.defId), worker: entry.host?.worker instanceof Worker };
        },
        { timeout: 20000 },
        expected,
      )
      .then((h) => h.jsonValue());
    if (ids.some((id) => manifest(id).class === 'script')) assert(report.combat.worker, 'Expected sandbox Worker');
    await sleep(500);
    report.combat.renderer = await c.page.evaluate(() =>
      document.querySelector('.ff-board') ? 'DOM fallback' : document.querySelector('canvas') ? 'canvas' : 'unknown',
    );
    if (report.combat.renderer !== 'canvas') console.warn('Spine and FX rendering unverified:', report.combat.renderer);
    await shot(c.page, 'combat');
  } catch (e) {
    if (c.page) await shot(c.page, 'room-failure').catch(() => {});
    throw e;
  } finally {
    report.errors.push(...c.problems);
    await c.close();
  }
}

const srv = await startServer({ host: '127.0.0.1', port: 0, quiet: true });
try {
  if (values.room) await room(srv);
  else await studio(srv);
  assert.deepEqual(report.errors, []);
  report.ok = true;
} catch (e) {
  report.ok = false;
  report.failure = e.message;
  process.exitCode = 1;
} finally {
  await srv.close();
  const summary = JSON.stringify(report, null, 2).replace(/#key=[^"\s]+/g, '#key=REDACTED');
  writeFileSync(resolve(out, 'report.json'), summary);
  if (!report.ok) console.error(summary.slice(-1300));
}
