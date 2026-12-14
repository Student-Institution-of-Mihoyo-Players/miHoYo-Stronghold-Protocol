// Shared summon data regressions retained after removal of DIY selection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GameData } from '../../server/match/gamedata.js';
import { operatorFixture, operatorKitData } from '../helpers/battleHarness.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}.json`, import.meta.url), 'utf8'));
const BACKUPS = operatorKitData();

// PRTS 卫戍协议/帮助 §战斗部署: grant the deploy limit, not the initial stock.
// A single ID applies to every skill. Lists are indexed by skill, with null for no hand card.
const operatorSummons = {
  char_003_kalts: 'token_10002_kalts_mon3tr',
  char_179_cgbird: 'token_10003_cgbird_bird',
  char_248_mgllan: ['token_10005_mgllan_drone1', 'token_10005_mgllan_drone2', 'token_10005_mgllan_drone3'],
  char_250_phatom: 'token_10007_phatom_twin',
  char_400_weedy: 'token_10009_weedy_cannon',
  char_2023_ling: ['token_10020_ling_soul1', 'token_10020_ling_soul2', 'token_10020_ling_soul3'],
  char_4048_doroth: 'token_10025_doroth_recttp',
  char_4055_bgsnow: 'token_10026_bgsnow_subbow',
  char_4072_ironmn: ['token_10027_ironmn_pile1', 'token_10027_ironmn_pile2', 'token_10027_ironmn_pile3'],
  char_1031_slent2: [null, 'token_10029_slent2_protrb', null],
  char_1034_jesca2: 'token_10032_jesca2_jckshd',
  char_4117_ray: 'token_10034_ray_sndbst',
  char_4179_monstr: 'token_10050_monstr_prosts',
  char_4195_radian: ['token_10051_radian_tower1', 'token_10052_radian_tower2', 'token_10053_radian_tower3'],
  char_1042_phatm2: [null, 'token_10054_phatm2_encdool', null],
  char_4212_nasti: ['token_10059_nasti_nstdef', 'token_10060_nasti_nstchr', 'token_10061_nasti_nstbld'],
  char_2027_wang: 'token_10064_wang_stone1',
  char_4228_closur: 'token_10066_closur_ourbase',
  char_1052_kalts2: [null, null, 'token_10068_kalts2_mtship'],
  char_4230_mcnist: 'token_10069_mcnist_mcgraf',
  char_4229_aphris: 'token_10070_aphris_pc',
};

/** The official hand count of `charId`'s summon under a module at its stage (null module = none). */
function expectedCount(charId, mod, stage) {
  switch (charId) {
    case 'char_248_mgllan':
      return mod === 'uniequip_003_mgllan' && stage >= 2 ? 4 : 3; // SUM-Y stage 2+: 最多同时部署4个
    case 'char_2023_ling':
      return mod === 'uniequip_002_ling' && stage >= 2 ? 4 : 3; // SUM-Y stage 2+
    case 'char_4195_radian':
      return 3;
    case 'char_4072_ironmn':
      return 2;
    case 'char_4212_nasti':
      return 2;
    case 'char_179_cgbird':
      return 3; // PRTS 幻影 备注
    case 'char_2027_wang':
      return mod === 'uniequip_002_wang' ? 8 : 7; // 7 at full potential, TRP-X +1
    case 'char_4048_doroth':
      return 9; // 10 / 13, the hand's 9 cap
    default:
      return 1;
  }
}

function* loadouts(record) {
  for (const moduleId of [null, ...(record.modules ?? []).map((m) => m.uniEquipId)]) {
    for (const { index: skillIndex } of record.skills) yield { skillIndex, moduleId };
  }
}

function checkHand(gd, id, loadout, tokens, count) {
  const tokenId = Array.isArray(tokens) ? tokens[loadout.skillIndex] : tokens;
  const expected = tokenId === null ? [] : [{ tokenId, count }];
  assert.deepEqual(
    gd.placeableTokens(id, loadout),
    expected,
    `${id} S${loadout.skillIndex + 1} ${loadout.moduleId ?? 'none'}`,
  );
}

test('operator summons grant the expected hand cards across tiers, forms, skills and modules', () => {
  const angelina = 'char_1015_aglna2'; // S3 places its own marker (#24).
  const checked = new Set();
  const markers = new Set();
  assert.equal(Object.keys(operatorSummons).length, 21);
  for (const [charId, tokens] of Object.entries({ ...operatorSummons, [angelina]: null })) {
    for (const tier of [5, 6]) {
      for (const elite of [false, true]) {
        const { record } = operatorFixture(charId, { tier, elite });
        const stage = elite ? (tier === 5 ? 1 : 3) : 0;
        for (const loadout of loadouts(record)) {
          const { chessId, defs } = operatorFixture(charId, { tier, elite, ...loadout });
          const gd = new GameData(defs, 'mode_multi_hard');
          checkHand(gd, chessId, loadout, tokens, expectedCount(charId, loadout.moduleId, stage));
          (charId === angelina ? markers : checked).add(chessId);
        }
      }
    }
  }
  assert.equal(checked.size, 456);
  assert.equal(markers.size, 12);
});

test('ordinary summons grant the expected hand cards for both forms and every loadout', () => {
  const gd = new GameData({ chess: load('chess'), tokens: load('tokens') }, 'mode_multi_hard');
  // Use record IDs directly so hidden Shamare is covered even outside the shop pool.
  const summons = {
    chess_char_2_02: [null, 'token_10000_silent_healrb'],
    chess_char_3_15: [null, 'token_10006_vodfox_doll'],
    chess_char_3_19: 'token_10028_vigil_wolf',
    chess_char_4_11: 'token_10041_cathy_catsld',
    chess_char_6_04: 'token_10017_skadi2_dedant',
    chess_char_6_11: 'token_10030_mlyss_wtrman',
  };
  assert.equal(Object.keys(summons).length, 6);
  const checked = new Set();
  for (const [base, tokens] of Object.entries(summons)) {
    for (const id of [`${base}_a`, `${base}_b`]) {
      for (const loadout of loadouts(gd.chess(id))) {
        checkHand(gd, id, loadout, tokens, base === 'chess_char_4_11' ? 2 : 1);
        checked.add(JSON.stringify([id, loadout]));
      }
    }
  }
  assert.equal(checked.size, 57);
});

test("the data: deploy limit / holding = the attribute frame + the token talents' max_deploy_count / max_deck_stack_cnt (a module token part of the same talent replaces it)", () => {
  const v = (tid, owner) => BACKUPS.tokens[tid].variants[owner];
  // 麦哲伦: 1 + 2 standing, 0 + 5 held; SUM-Y +3 held, stage 3 its token part max_deploy_count 3 ⇒ 4
  const d1 = 'token_10005_mgllan_drone1';
  assert.deepEqual(
    [v(d1, 'char_248_mgllan@2/1/4/0').stats.deployLimit, v(d1, 'char_248_mgllan@2/1/4/0').stats.deckStack],
    [3, 5],
  );
  assert.deepEqual(
    [
      v(d1, 'char_248_mgllan@2/60/7/1').byModule.uniequip_003_mgllan.stats.deployLimit,
      v(d1, 'char_248_mgllan@2/60/7/1').byModule.uniequip_003_mgllan.stats.deckStack,
    ],
    [3, 8],
  );
  assert.deepEqual(
    [
      v(d1, 'char_248_mgllan@2/60/7/3').byModule.uniequip_003_mgllan.stats.deployLimit,
      v(d1, 'char_248_mgllan@2/60/7/3').byModule.uniequip_003_mgllan.stats.deckStack,
    ],
    [4, 8],
  );
  // 夜莺's 幻影: its visible talent's max_deploy_count 2 (RIN-Y stage 3 restates the same talent: not counted twice)
  const ph = 'token_10003_cgbird_bird';
  assert.equal(v(ph, 'char_179_cgbird@2/1/4/0').stats.deployLimit, 3);
  assert.equal(v(ph, 'char_179_cgbird@2/60/7/3').byModule.uniequip_003_cgbird.stats.deployLimit, 3);
  // 望's 棋子: the rank-2 talent (+1) is a potential talent (望's 潜能 3) — at full potential 6 + 1 = 7, holding 7 + 1 = 8
  assert.deepEqual(
    [
      v('token_10064_wang_stone1', 'char_2027_wang@2/1/4/0').stats.deployLimit,
      v('token_10064_wang_stone1', 'char_2027_wang@2/1/4/0').stats.deckStack,
    ],
    [7, 8],
  );
  // the chess summons of tokens.json have no such talent: 凯瑟琳's 爬行号 2 of 3, everyone else 1
  const tokens = load('tokens');
  assert.equal(tokens.token_10041_cathy_catsld.variants.chess_char_4_11_a.stats.deployLimit, 2);
  assert.equal(tokens.token_10000_silent_healrb.variants.chess_char_2_02_a.stats.deployLimit, 1);
});

test("#24 a summon no owner shows is never a hand card: 予愿安洁莉娜 S3's “一会儿见！” is not placeable, every placeable summon is displayed", () => {
  const MARKER = 'token_10071_aglna2_agairp';
  assert.equal(BACKUPS.tokens[MARKER].placeable, false);
  const shows = (v) =>
    (v.sources ?? []).includes('display') ||
    Object.values(v.bySkill ?? {}).some((a) => (a.sources ?? []).includes('display'));
  for (const t of [...Object.values(load('tokens')), ...Object.values(BACKUPS.tokens)]) {
    if (t.kind !== 'summon') continue;
    if (t.placeable)
      assert.ok(Object.values(t.variants).some(shows), `${t.tokenId} ${t.name}: placeable and displayed`);
    else if (!Object.values(t.variants).some(shows))
      assert.ok(
        t.displayType === 'HIDDEN' || t.tokenId === MARKER,
        `${t.tokenId} ${t.name}: undisplayed ⇒ HIDDEN (or the marker)`,
      );
  }
});
