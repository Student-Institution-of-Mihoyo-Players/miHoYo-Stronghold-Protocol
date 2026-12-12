// Shared summon data regressions retained after removal of DIY selection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { operatorKitData } from '../helpers/battleHarness.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}.json`, import.meta.url), 'utf8'));
const BACKUPS = operatorKitData();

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
