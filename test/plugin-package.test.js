// Plugin author resources in full/lite/update releases and Docker. Offline, no listening sockets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build, isRefused, plan, selectTracked, stageProblems } from '../tools/package.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ENV = { ...process.env, SP_PACKAGE_SCAN_USER: '0' };
const HSR_META_SCRIPTS = new Set([
  'hsr-clara',
  'hsr-jade',
  'hsr-pom-pom-king',
  'hsr-topaz',
  'hsr-fugue',
  'hsr-cerydra',
  'hsr-pearl',
  'hsr-aventurine',
  'hsr-yao-guang',
  'hsr-silver-wolf-lv999',
  'hsr-lingsha',
  'hsr-yunli',
  'hsr-summeretto-robin',
  'hsr-robin',
  'hsr-jiaoqiu',
  'hsr-mortenax-blade',
]);
const REQUIRED = [
  'tools/plugin.mjs',
  'test/helpers/battleHarness.js',
  'test/fixtures/operator-kits-data.json',
  'schemas/plugin.schema.json',
  'schemas/overlay.schema.json',
  'schemas/records.schema.json',
  'schemas/dsl.schema.json',
  'schemas/ui.schema.json',
  'schemas/catalog.schema.json',
  'plugins/README.md',
  'plugins/AGENTS.md',
  'plugins/_template/ui/ui/index.html',
  'plugins/_template/script/test/guard.test.js',
  'docs/PLUGINS.md',
  'docs/PLUGIN-GUIDE.md',
  'docs/PLUGIN-DSL.md',
  'docs/PLUGIN-API.md',
  'docs/plugin-catalog.example.json',
  'plugins/hsr-march-test/plugin.json',
  'plugins/hsr-march-test/plugin.lock.json',
  'plugins/hsr-march-test/README.md',
  'plugins/hsr-march-test/data/operator.json',
  'plugins/hsr-anaxa-test/plugin.json',
  'plugins/hsr-anaxa-test/plugin.lock.json',
  'plugins/hsr-anaxa-test/README.md',
  'plugins/hsr-anaxa-test/data/operator.json',
  'plugins/hsr-anaxa-test/i18n/en.json',
  'plugins/hsr-evernight-test/plugin.json',
  'plugins/hsr-evernight-test/plugin.lock.json',
  'plugins/hsr-evernight-test/README.md',
  'plugins/hsr-evernight-test/data/operator.json',
  'plugins/hsr-evernight-test/data/token.json',
  ...['hsr-cipher', 'hsr-hyacine'].flatMap((id) =>
    ['README.md', 'plugin.json', 'plugin.lock.json', 'data/operator.json', 'i18n/en.json', 'voice-catalog.json'].map(
      (file) => `plugins/${id}/${file}`,
    ),
  ),
  'plugins/hsr-hyacine/data/token.json',
  'plugins/hsr-welt/plugin.json',
  'plugins/hsr-welt/plugin.lock.json',
  'plugins/hsr-welt/README.md',
  'plugins/hsr-welt/operators/hsr_welt.json',
  'plugins/hsr-hysilens/plugin.json',
  'plugins/hsr-hysilens/sim/index.js',
  'plugins/hsr-hysilens/plugin.lock.json',
  'plugins/hsr-hysilens/README.md',
  'plugins/hsr-hysilens/data/operator.json',
  'plugins/hsr-hysilens/i18n/en.json',
  'plugins/currency-protocol/plugin.json',
  'plugins/currency-protocol/plugin.lock.json',
  'plugins/currency-protocol/README.md',
  'plugins/currency-roster-test/README.md',
  'plugins/currency-roster-test/plugin.json',
  'plugins/currency-roster-test/plugin.lock.json',
  'plugins/currency-roster-test/roster.json',
  'plugins/currency-roster-test/data/hide-original.json',
  'plugins/currency-roster-test/i18n/en.json',
  'plugins/hsr-natasha/README.md',
  'plugins/hsr-natasha/plugin.json',
  'plugins/hsr-natasha/plugin.lock.json',
  'plugins/hsr-natasha/data/operator.json',
  'plugins/hsr-natasha/i18n/en.json',
  'plugins/hsr-natasha/sim/index.js',
  'plugins/hsr-guinaifen/README.md',
  'plugins/hsr-guinaifen/voice-catalog.json',
  'plugins/hsr-guinaifen/plugin.json',
  'plugins/hsr-guinaifen/plugin.lock.json',
  'plugins/hsr-guinaifen/data/operator.json',
  'plugins/hsr-guinaifen/i18n/en.json',
  'plugins/hsr-guinaifen/sim/index.js',
  'plugins/currency-roster-test/modules/bonds/xianzhou-fleet/README.md',
  'plugins/hsr-aglaea/README.md',
  'plugins/hsr-aglaea/plugin.json',
  'plugins/hsr-aglaea/plugin.lock.json',
  'plugins/hsr-aglaea/data/operator.json',
  'plugins/hsr-aglaea/data/token.json',
  'plugins/hsr-aglaea/data/trait.json',
  'plugins/hsr-aglaea/i18n/en.json',
  'plugins/hsr-aglaea/sim/index.js',
  'plugins/hsr-imbibitor-lunae/README.md',
  'plugins/hsr-imbibitor-lunae/plugin.json',
  'plugins/hsr-imbibitor-lunae/plugin.lock.json',
  'plugins/hsr-imbibitor-lunae/data/operator.json',
  'plugins/hsr-imbibitor-lunae/data/token.json',
  'plugins/hsr-imbibitor-lunae/data/trait.json',
  'plugins/hsr-imbibitor-lunae/i18n/en.json',
  'plugins/hsr-imbibitor-lunae/sim/index.js',
  'plugins/hsr-aglaea/test/aglaea.test.js',
  'plugins/hsr-mydei/plugin.json',
  'plugins/hsr-mydei/plugin.lock.json',
  'plugins/hsr-mydei/README.md',
  'plugins/hsr-mydei/data/operator.json',
  'plugins/hsr-mydei/data/trait.json',
  'plugins/hsr-mydei/i18n/en.json',
  'plugins/hsr-mydei/i18n/ja.json',
  'plugins/hsr-mydei/i18n/ko.json',
  'plugins/hsr-mydei/i18n/zh-TW.json',
  'plugins/hsr-sunday/plugin.json',
  'plugins/hsr-trailblazer/plugin.json',
  'plugins/hsr-sunday/plugin.lock.json',
  'plugins/hsr-trailblazer/plugin.lock.json',
  'plugins/hsr-sunday/README.md',
  'plugins/hsr-trailblazer/README.md',
  'plugins/hsr-sunday/data/operator.json',
  'plugins/hsr-trailblazer/data/operator.json',
  'plugins/hsr-sunday/data/trait.json',
  'plugins/hsr-trailblazer/data/trait.json',
  'plugins/hsr-sunday/sim/index.js',
  'plugins/hsr-trailblazer/sim/index.js',
  'plugins/hsr-sunday/i18n/en.json',
  'plugins/hsr-trailblazer/i18n/en.json',
  ...[
    'hsr-black-swan',
    'hsr-feixiao',
    'hsr-castorice',
    'hsr-ruan-mei',
    'hsr-sparxie',
    'hsr-sparkle',
    'hsr-kafka',
    'hsr-firefly',
    'hsr-topaz',
    'hsr-jing-yuan',
    'hsr-fugue',
    'hsr-boothill',
    'hsr-cerydra',
    'hsr-pearl',
    'hsr-clara',
    'hsr-xueyi',
    'hsr-jade',
    'hsr-phainon',
    'hsr-ashveil',
    'hsr-aha',
    'hsr-pom-pom-king',
    'hsr-blade',
    'hsr-aventurine',
    'hsr-yao-guang',
    'hsr-silver-wolf-lv999',
    'hsr-lingsha',
    'hsr-yunli',
    'hsr-evanescia',
    'hsr-the-herta',
    'hsr-summeretto-robin',
    'hsr-bailu',
    'hsr-robin',
    'hsr-jiaoqiu',
    'hsr-mortenax-blade',
    'hsr-luocha',
    'hsr-jingliu',
    'hsr-fu-xuan',
    'hsr-the-dahlia',
    'hsr-rappa',
    'hsr-serval',
    'hsr-hanya',
    'hsr-huohuo',
    'hsr-acheron',
    'hsr-tribbie',
    'hsr-cyrene',
    'hsr-himeko-departure',
    'hsr-waveflair-aventurine',
  ].flatMap((id) =>
    [
      'README.md',
      'plugin.json',
      'plugin.lock.json',
      'data/operator.json',
      'data/trait.json',
      'sim/index.js',
      'i18n/en.json',
      ...(['hsr-clara', 'hsr-xueyi', 'hsr-jade', 'hsr-phainon', 'hsr-ashveil', 'hsr-aha', 'hsr-pom-pom-king'].includes(
        id,
      )
        ? ['i18n/ja.json', 'i18n/ko.json', 'i18n/zh-TW.json']
        : []),
      ...(['hsr-castorice', 'hsr-topaz', 'hsr-jing-yuan', 'hsr-lingsha', 'hsr-summeretto-robin'].includes(id)
        ? ['data/token.json']
        : []),
      ...(HSR_META_SCRIPTS.has(id) ? ['meta/index.js'] : []),
    ].map((file) => `plugins/${id}/${file}`),
  ),
  'plugins/currency-protocol/modules/bonds/grand-restaurant/bond.json',
  'plugins/currency-protocol/modules/bonds/counter/bond.json',
  'plugins/currency-protocol/modules/bonds/phantasmoon-games/bond.json',
  'plugins/currency-protocol/modules/bonds/thousand-stars-guild/bond.json',
  'plugins/currency-protocol/modules/bonds/stellaron-hunters/bond.json',
  'plugins/currency-protocol/modules/bonds/little-giants/bond.json',
  'plugins/currency-protocol/modules/bonds/girls-band/bond.json',
  'plugins/currency-protocol/modules/bonds/energy/bond.json',
  'plugins/currency-protocol/modules/bonds/elation/bond.json',
  'plugins/currency-protocol/modules/bonds/high-cloud-quintet/bond.json',
  'plugins/currency-protocol/modules/bonds/high-cloud-quintet/README.md',
  'plugins/currency-protocol/i18n/en.json',
  'plugins/currency-protocol/i18n/ja.json',
  'plugins/currency-protocol/i18n/ko.json',
  'plugins/currency-protocol/i18n/zh-TW.json',
  'plugins/currency-protocol/modules/bonds/beast-garden/README.md',
  'plugins/currency-protocol/modules/bonds/beast-garden/bond.json',
  'plugins/currency-protocol/modules/bonds/damage-over-time/bond.json',
  'plugins/currency-protocol/modules/bonds/stellaron-hunters/bond.json',
  'plugins/currency-protocol/modules/bonds/stellaron-hunters/bounties.json',
  'plugins/currency-protocol/modules/bonds/stellaron-hunters/README.md',
  'plugins/currency-protocol/modules/bonds/area-attack/bond.json',
  'plugins/currency-protocol/modules/bonds/area-attack/README.md',
  'plugins/currency-protocol/modules/bonds/girls-band/README.md',
  'plugins/currency-protocol/modules/bonds/girls-band/bond.json',
  'plugins/currency-protocol/modules/bonds/little-giants/README.md',
  'plugins/currency-protocol/modules/bonds/little-giants/bond.json',
  'plugins/currency-protocol/modules/bonds/dreamweave/README.md',
  'plugins/currency-protocol/modules/bonds/dreamweave/bond.json',
  'plugins/currency-protocol/modules/bonds/guard/README.md',
  'plugins/currency-protocol/modules/bonds/guard/bond.json',
  'plugins/currency-protocol/modules/bonds/roster-bonds.json',
  'plugins/currency-protocol/modules/bonds/follow-up/README.md',
  'plugins/currency-protocol/modules/bonds/follow-up/bond.json',
  'plugins/currency-protocol/modules/bonds/trailblaze-silver-rail/README.md',
  'plugins/currency-protocol/modules/bonds/trailblaze-silver-rail/bond.json',
  'plugins/currency-protocol/modules/bonds/xianzhou-fleet/bond.json',
  'plugins/currency-protocol/modules/bonds/stellar-travelers/bond.json',
  'plugins/currency-protocol/modules/bonds/stellar-travelers/README.md',
  'plugins/currency-protocol/modules/bonds/break/bond.json',
  'plugins/currency-protocol/modules/bonds/healing/bond.json',
  'plugins/currency-protocol/modules/bonds/healing/README.md',
  'plugins/currency-protocol/modules/bonds/summon/bond.json',
  'plugins/currency-protocol/modules/bonds/summon/README.md',
];
const PRIVATE = [
  'plugins/mine/plugin.json',
  'plugins/config.json',
  'plugins/.studio-key',
  'plugins/_dist/mine.zip',
  'plugins/_moved/mine/file.js',
  'plugins/_incoming/mine/plugin.json',
  'plugins/_replaced/mine/plugin.json',
  'handoff/notes.md',
  'pv/movie.mp4',
  '3，9，11回合情况/notes.txt',
  'docs/research/10-networking-hosting.md',
  'test/helpers/other.js',
  'test/helpers/battleHarness.js/extra',
  'test/e2e/out/private.png',
  'plugins/hsr-march-test/assets/art/march7/avatar.png',
  'plugins/hsr-march-test/fx/ice-hit-v2.png',
  'plugins/hsr-march-test/voice/local.ogg',
  'plugins/hsr-anaxa-test/assets/art/anaxa/avatar.png',
  'plugins/hsr-anaxa-test/assets/spine/anaxa/anaxa.skel',
  'plugins/hsr-anaxa-test/voice/select.ogg',
  'plugins/hsr-evernight-test/assets/art/evernight/jellyfish-cluster-v5.png',
  'plugins/hsr-cipher/assets/art/cipher/avatar.png',
  'plugins/hsr-hyacine/voice/cn/local.mp3',
  'plugins/hsr-welt/assets/art/welt/avatar.png',
  'plugins/hsr-welt/assets/spine/welt/welt.skel',
  'plugins/hsr-welt/voice/local.ogg',
  'plugins/hsr-hysilens/assets/spine/hysilens/hysilens.skel',
  'plugins/hsr-hysilens/voice/local.ogg',
  'plugins/currency-protocol/assets/chimeras/shuoguaihua/walk-00.png',
  'plugins/currency-roster-test/assets/test.png',
  'plugins/hsr-guinaifen/assets/spine/1210.skel',
  'plugins/hsr-guinaifen/fx/burst.png',
  'plugins/hsr-natasha/assets/art/natasha/avatar.png',
  'plugins/hsr-natasha/assets/spine/natasha/1105.skel',
  'plugins/hsr-natasha/fx/shell.png',
  'plugins/hsr-guinaifen/voice/cn/attack-1.ogg',
  'plugins/hsr-aglaea/assets/art/aglaea/avatar.png',
  'plugins/hsr-aglaea/fx/garmentmaker.png',
  'plugins/hsr-aglaea/voice/en/skill1.mp3',
  'plugins/hsr-imbibitor-lunae/assets/art/imbibitor-lunae/portrait.png',
  'plugins/hsr-imbibitor-lunae/assets/art/terrae/avatar.png',
  'plugins/hsr-imbibitor-lunae/assets/spine/imbibitor-lunae/1213.skel',
  'plugins/hsr-imbibitor-lunae/fx/dragon.png',
  'plugins/hsr-imbibitor-lunae/voice/en/skill1.mp3',
  'plugins/hsr-mydei/assets/art/mydei/avatar.png',
  'plugins/hsr-mydei/assets/spine/mydei/1404.skel',
  'plugins/hsr-mydei/voice/skill-1.mp3',
  'plugins/hsr-sunday/assets/art/sunday/avatar.png',
  'plugins/hsr-trailblazer/assets/art/trailblazer/avatar.png',
  'plugins/hsr-sunday/assets/spine/sunday/sunday.skel',
  'plugins/hsr-trailblazer/assets/spine/trailblazer/trailblazer.skel',
  'plugins/hsr-sunday/fx/paper-doll.png',
  'plugins/hsr-trailblazer/fx/wave.png',
  'plugins/hsr-sunday/voice/cn/skill-01.ogg',
  'plugins/hsr-trailblazer/voice/cn/skill-01.ogg',
  'plugins/hsr-black-swan/assets/art/black-swan/avatar.png',
  'plugins/hsr-black-swan/fx/arcana-circle.png',
  'plugins/hsr-feixiao/assets/spine/feixiao/feixiao.skel',
  'plugins/hsr-castorice/assets/spine/pollux/pollux.skel',
  'plugins/hsr-ruan-mei/fx/plum-field.png',
  'plugins/hsr-sparxie/assets/art/sparxie/avatar.png',
  'plugins/hsr-sparxie/assets/spine/sparxie/sparxie.skel',
  'plugins/hsr-sparkle/assets/art/sparkle/avatar.png',
  'plugins/hsr-sparkle/assets/spine/sparkle/sparkle.skel',
  'plugins/hsr-kafka/assets/art/kafka/avatar.png',
  'plugins/hsr-kafka/assets/spine/kafka/kafka.skel',
  'plugins/hsr-clara/assets/art/002/avatar.webp',
  'plugins/hsr-clara/assets/spine/002/002.skel',
  'plugins/hsr-xueyi/assets/art/004/avatar.webp',
  'plugins/hsr-xueyi/assets/spine/004/004.skel',
  'plugins/hsr-jade/assets/art/005/avatar.webp',
  'plugins/hsr-jade/assets/spine/005/005.skel',
  'plugins/hsr-phainon/assets/art/007/avatar.webp',
  'plugins/hsr-phainon/assets/spine/007/007.skel',
  'plugins/hsr-ashveil/assets/art/008/avatar.webp',
  'plugins/hsr-ashveil/assets/spine/008/008.skel',
  'plugins/hsr-aha/assets/art/009/avatar.webp',
  'plugins/hsr-aha/assets/spine/009/009.skel',
  'plugins/hsr-pom-pom-king/assets/art/010/avatar.webp',
  'plugins/hsr-pom-pom-king/assets/spine/010/010.skel',
  'plugins/hsr-topaz/assets/spine/topaz/topaz.skel',
  'plugins/hsr-jing-yuan/assets/spine/jing-yuan/jing-yuan.skel',
  'plugins/hsr-fugue/assets/spine/fugue/fugue.skel',
  'plugins/hsr-firefly/assets/art/firefly/avatar.png',
  'plugins/hsr-firefly/assets/spine/firefly/firefly.skel',
  'plugins/hsr-blade/assets/art/blade/avatar.png',
  'plugins/hsr-blade/assets/spine/blade/blade.skel',
  'plugins/hsr-aventurine/assets/art/aventurine/avatar.png',
  'plugins/hsr-aventurine/assets/spine/aventurine/aventurine.skel',
  'plugins/hsr-yao-guang/assets/art/yao-guang/avatar.png',
  'plugins/hsr-yao-guang/assets/spine/yao-guang/yao-guang.skel',
  'plugins/hsr-silver-wolf-lv999/assets/art/silver-wolf-lv999/avatar.png',
  'plugins/hsr-silver-wolf-lv999/assets/spine/silver-wolf-lv999/silver-wolf-lv999.skel',
  'plugins/hsr-yao-guang/fx/hunt-eye.png',
  'plugins/currency-protocol/assets/bonds/golden-hotel.png',
  'plugins/currency-protocol/assets/bonds/break.webp',
  'plugins/currency-protocol/assets/bonds/counter.png',
  'plugins/currency-protocol/assets/bonds/energy.png',
  'plugins/currency-protocol/assets/bonds/healing.webp',
  'plugins/currency-protocol/assets/bonds/beast-garden.png',
  'plugins/currency-protocol/assets/bonds/trailblaze-silver-rail.png',
  'plugins/currency-protocol/assets/ui/space-anchor-256.png',
];

test('full and lite include author resources, refuse even tracked private plugins and all other tests', () => {
  assert.deepEqual(selectTracked([...REQUIRED, ...PRIVATE]).keep, [...REQUIRED].sort());
  for (const file of PRIVATE) assert.equal(isRefused(file), true, file);
  for (const lite of [false, true]) {
    const p = plan(ROOT, { lite, allowDirty: true, scan: false, measure: false });
    for (const file of REQUIRED) assert.ok(p.files.includes(file), `${lite ? 'lite' : 'full'}: ${file}`);
    assert.ok(!p.files.some((file) => PRIVATE.includes(file)));
    assert.deepEqual(
      p.problems.filter((x) => !x.startsWith('missing art:') && !x.startsWith('no art under')),
      [],
    );
  }
});

/** Every data, translation and script file a manifest names. Media is distributed separately. */
function declaredFiles(manifest) {
  const files = [];
  const walk = (value) => {
    if (typeof value === 'string') {
      if (/^[\w./-]+\.(json|js)$/.test(value)) files.push(value);
    } else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  for (const [key, value] of Object.entries(manifest)) if (key !== 'assets') walk(value);
  return files;
}

test('full and lite ship every data, translation and script file the shipped plugins declare', () => {
  for (const lite of [false, true]) {
    const files = new Set(plan(ROOT, { lite, allowDirty: true, scan: false, measure: false }).files);
    const manifests = [...files].filter((file) => /^plugins\/(hsr|currency)-[^/]+\/plugin\.json$/.test(file));
    assert.ok(manifests.includes('plugins/hsr-evanescia/plugin.json'));
    const missing = manifests.flatMap((file) =>
      declaredFiles(JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8')))
        .map((rel) => path.posix.join(path.posix.dirname(file), rel))
        .filter((rel) => !files.has(rel)),
    );
    assert.deepEqual(missing, [], lite ? 'lite' : 'full');
  }
});

test('stage guard allows the exact harness but rejects private plugin and extra test leaves', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-plugin-stage-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (file) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), '');
  };
  put('test/helpers/battleHarness.js');
  assert.deepEqual(stageProblems(dir, new Set(['test/helpers/battleHarness.js']), { env: ENV }).problems, []);
  for (const file of ['plugins/config.json', 'plugins/mine/plugin.json', 'test/helpers/extra.js']) put(file);
  const problems = stageProblems(
    dir,
    new Set([
      'test/helpers/battleHarness.js',
      'plugins/config.json',
      'plugins/mine/plugin.json',
      'test/helpers/extra.js',
    ]),
    { env: ENV },
  ).problems;
  for (const file of ['plugins/config.json', 'plugins/mine/plugin.json', 'test/helpers/extra.js'])
    assert.ok(problems.includes(`refused: ${file} is in the stage`));
});

const hasZip =
  !spawnSync('zip', ['-v']).error || /bsdtar/.test(spawnSync('tar', ['--version'], { encoding: 'utf8' }).stdout || '');
test(
  'offline release stage runs plugin CLI, native author harness and sandbox trials; mounted plugins do not hide templates',
  { skip: !hasZip && 'no zip / bsdtar', timeout: 120000 },
  (t) => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-author-release-'));
    t.after(() => fs.rmSync(out, { recursive: true, force: true }));
    const p = plan(ROOT, { lite: true, allowDirty: true, scan: false, measure: false });
    assert.deepEqual(p.problems, []);
    const { stage } = build(ROOT, p, { out, install: false, keepStage: true, env: ENV, log() {} });
    // No registry access in a unit test: copy the locally installed production lock entries as real files.
    const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json')));
    for (const [rel, entry] of Object.entries(lock.packages)) {
      if (!rel.startsWith('node_modules/') || entry.dev || entry.link) continue;
      assert.ok(fs.statSync(path.join(ROOT, rel)).isDirectory(), `npm ci needed: ${rel}`);
      fs.cpSync(path.join(ROOT, rel), path.join(stage, rel), { recursive: true, dereference: true });
    }
    let env = { ...ENV, SP_PLUGIN_SCRIPTS: 'sandbox' };
    delete env.NODE_TEST_CONTEXT;
    delete env.SP_PLUGIN_RESOURCES;
    const run = (args) => {
      const r = spawnSync(process.execPath, args, {
        cwd: stage,
        env,
        encoding: 'utf8',
        timeout: 90000,
        maxBuffer: 4 * 1024 * 1024,
      });
      assert.equal(r.status, 0, `${args.join(' ')}\n${r.stdout}\n${r.stderr}`);
      return r.stdout;
    };
    run(['tools/vendor.mjs']);
    run([
      '--input-type=module',
      '-e',
      `
      import assert from 'node:assert/strict';
      import { makeBattle, operatorFixture, operatorKitData } from './test/helpers/battleHarness.js';
      assert.ok(operatorKitData().units.char_2023_ling);
      const operator = operatorFixture('char_2023_ling');
      const battle = makeBattle({ units: [{ operator, row: 10, col: 5 }] });
      battle.step(1);
      assert.ok(battle.unit(operator.chessId));
      `,
    ]);
    const pkg = JSON.parse(fs.readFileSync(path.join(stage, 'package.json')));
    assert.equal(pkg.dependencies.ses, '2.3.0');
    assert.equal(pkg.dependencies.acorn, '8.18.0');
    assert.equal(pkg.scripts.test, undefined, 'the release still omits the development test command');
    for (const [module, file] of [
      ['ses', 'ses.umd.js'],
      ['acorn', 'acorn.mjs'],
    ]) {
      assert.ok(!fs.lstatSync(path.join(stage, 'node_modules', module)).isSymbolicLink());
      assert.ok(fs.statSync(path.join(stage, 'public/vendor', file)).size > 0);
    }
    run([
      '--permission',
      `--allow-fs-read=${fs.realpathSync(stage)}`,
      '--input-type=module',
      '-e',
      "await import('ses'); await import('acorn');",
    ]);
    for (const command of [
      ['new'],
      ['list', '--json'],
      ['surface'],
      ['errors'],
      ['catalog', 'docs/plugin-catalog.example.json', '--json'],
    ])
      run(['tools/plugin.mjs', ...command]);
    for (const template of ['ui', 'dsl', 'script']) {
      run(['tools/plugin.mjs', 'new', template, `release-${template}`]);
      run(['tools/plugin.mjs', 'check', `release-${template}`, '--strict']);
      run(['tools/plugin.mjs', 'pack', `release-${template}`, '--zip']);
    }
    assert.match(run(['tools/plugin.mjs', 'test', 'release-script']), /ℹ fail 0\b/); // the spec report on every Node version
    run([
      '--input-type=module',
      '-e',
      `
      import assert from 'node:assert/strict';
      import { createPluginRegistry } from './server/plugins/registry.js';
      import { createPluginFiles } from './server/studio/files.js';
      import { createTrialBench } from './server/studio/trial.js';
      import { trialOptions } from './server/studio/trialOptions.js';
      import { trialScenario, chooseOperator } from './server/studio/trialScenario.js';
      import { readStudioData } from './server/studio/gameData.js';
      import path from 'node:path';
      const dirs = Object.fromEntries(['public','data','shared','packs','plugins'].map(k => [k+'Dir', path.resolve(k)]));
      const registry = createPluginRegistry(dirs, { scriptMode: 'sandbox' });
      assert.deepEqual(trialOptions(dirs.dataDir).golden, []);
      const data = readStudioData(dirs.dataDir);
      await assert.rejects(trialScenario({ scenario: 'golden:bonds:bond-deputShip-low' }, data, chooseOperator(data)), { code: 'PLUGIN_STUDIO_TRIAL_SCENARIO' });
      const bench = createTrialBench({ registry, files: createPluginFiles(dirs.pluginsDir) });
      try { for (const id of ['release-dsl','release-script']) {
        const result = await bench.run({ id, scenario: 'dummy', seconds: 1, seed: 7 });
        assert.equal(result.ok, true, JSON.stringify(result));
        assert.deepEqual(result.plugin.errors, []);
        assert.ok(result.plugin.frames.length > 0);
      } } finally { bench.close(); }
    `,
    ]);
    // Emulate Docker's empty /app/plugins mount. The only templates are now in the root-owned resource location.
    fs.renameSync(path.join(stage, 'plugins'), path.join(stage, 'plugin-resources'));
    fs.mkdirSync(path.join(stage, 'plugins'));
    env = { ...env, SP_PLUGIN_RESOURCES: path.join(stage, 'plugin-resources') };
    for (const template of ['ui', 'script']) {
      run(['tools/plugin.mjs', 'new', template, `mounted-${template}`]);
      run(['tools/plugin.mjs', 'check', `mounted-${template}`, '--strict']);
    }
    for (const file of ['README.md', 'AGENTS.md']) assert.ok(fs.existsSync(path.join(stage, 'plugin-resources', file)));
  },
);

test('Docker copies real production dependencies and separate author resources with narrow context exceptions', () => {
  const docker = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
  // (.gitattributes gives .dockerignore no eol: a Windows checkout with core.autocrlf has CRLF lines, as Docker allows)
  const ignore = fs.readFileSync(path.join(ROOT, '.dockerignore'), 'utf8').split(/\r?\n/);
  assert.match(docker, /npm ci --omit=dev --ignore-scripts/);
  assert.match(docker, /COPY --from=deps \/app\/node_modules \.\/node_modules/);
  assert.match(docker, /SP_PLUGIN_RESOURCES=\/app\/plugin-resources/);
  assert.match(docker, /COPY --from=build \/app\/plugin-resources \.\/plugin-resources/);
  assert.match(docker, /chown node:node \/app\/plugins/);
  const images = docker.split(/^FROM /m);
  const buildDocs = images
    .at(-2)
    .split(/\r?\n/)
    .filter((line) => line.startsWith('COPY docs/'))
    .join(' ');
  const runtimeDocs = images
    .at(-1)
    .split(/\r?\n/)
    .filter((line) => line.startsWith('COPY --from=build /app/docs/'))
    .join(' ');
  for (const file of ['ASSETS.md', 'BOT_STRATEGIES.md', 'DEPLOY.md', 'I18N.md', 'PLAYING.md', 'SKINS.md']) {
    assert.ok(buildDocs.includes(`docs/${file}`), `${file} is missing from the build stage`);
    assert.ok(runtimeDocs.includes(`/app/docs/${file}`), `${file} is missing from the runtime image`);
  }
  const noticeCopy = images
    .at(-1)
    .split(/\r?\n/)
    .find((line) => /^COPY LICENSE NOTICE\.md THIRD-PARTY-NOTICES\.md \.\/$/.test(line));
  assert.ok(noticeCopy, 'the deployment guide and notices must ship with their license files');
  const docPatterns = runtimeDocs.split(' ').filter((token) => token.startsWith('/app/docs/'));
  for (const doc of ['DEPLOY.md', 'PLAYING.md', 'I18N.md']) {
    const markdown = fs.readFileSync(path.join(ROOT, 'docs', doc), 'utf8');
    for (const [, href] of markdown.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(?:https?:|#)/.test(href)) continue;
      const target = path.posix.normalize(path.posix.join('docs', href.split('#')[0]));
      assert.ok(
        docPatterns.some((pattern) => path.posix.matchesGlob(`/app/${target}`, pattern)) ||
          noticeCopy.split(' ').includes(target),
        `Docker docs/${doc} link target is missing: ${href}`,
      );
    }
  }
  for (const file of [
    'tools/plugin.mjs',
    'test/helpers/battleHarness.js',
    'test/fixtures/operator-kits-data.json',
    'schemas',
  ])
    assert.ok(docker.includes(`COPY --from=build /app/${file} ./${file}`), file);
  for (const rule of [
    'node_modules',
    'public/vendor',
    'plugins/*',
    '!plugins/_template/',
    '!plugins/README.md',
    '!plugins/AGENTS.md',
    'test/*',
    '!test/helpers/',
    'test/helpers/*',
    '!test/helpers/battleHarness.js',
    '!test/fixtures/',
    'test/fixtures/*',
    '!test/fixtures/operator-kits-data.json',
    'handoff',
    'pv',
    '3，9，11回合情况',
  ])
    assert.ok(ignore.includes(rule), rule);
});
