// 作战统计的手机端比例 (GitHub #817): the panel is ported at its desktop sizes (12–16 px text, 340 px wide),
// but theme.css clamps the layout root `1rem` at 40 px on a phone, where the in-match HUD text is 6–7 px — the card took
// 40 % of an 844 × 390 screen at twice the HUD's size. What this file guards: a short touch-screen override exists in
// screens/game.css, it is the HUD's proportion (9–12 px text, 24 px thumbs, 36 px touch rows, 300 px wide), it keeps
// 文字大小 working (every font-size still reads --t), and it wins the cascade — it must come after the coarse-pointer
// 44 px touch rule, not before. Desktop and tablet sizes stay the original ones.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unscaled } from '../helpers/uiSize.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CSS = unscaled(readFileSync(path.join(ROOT, 'public/css/screens/game.css'), 'utf8'));

const PHONE = '@media (max-height: 600px) and (pointer: coarse), (max-height: 600px) and (any-pointer: coarse) {';

/** The body of the block whose brace opens at `open` (the character before it is '{'), by brace matching. */
function blockAt(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open + 1, i);
  }
  throw new Error('unbalanced braces');
}

const at = CSS.indexOf(PHONE);
const phone = at < 0 ? '' : blockAt(CSS, CSS.indexOf('{', at));

describe('作战统计 on short touch screens: the HUD proportion', () => {
  test('a phone override exists and targets short coarse-pointer screens (not tablets, not a mouse window)', () => {
    assert.ok(at >= 0, 'the (max-height: 600px) coarse-pointer media block is missing');
    assert.match(PHONE, /\(pointer: coarse\)/);
    assert.match(PHONE, /\(any-pointer: coarse\)/, 'the fallback for browsers that report only any-pointer');
  });

  test('it is the HUD scale, not the desktop one: 300 px wide, 9–12 px text, 24 px thumbs, 36 px touch rows', () => {
    assert.match(
      phone,
      /\.combat-metrics \{\n(?:.*\n)*?\s*width: min\(\s*max\(5rem, 300px\),\s*calc\(100vw - var\(--sa-l, 0px\) - var\(--sa-r, 0px\) - 0?\.48rem\)\s*\);/,
      'the card is 300 px wide, still clamped inside the safe area',
    );
    assert.match(
      phone,
      /\.combat-metrics \{\n(?:.*\n)*?\s*font-size: max\(calc\(0?\.2 \* var\(--t\)\), 9px\);/,
      'body text at 9 px (was 12) and still on --t',
    );
    assert.match(
      phone,
      /\.combat-metrics__head h2 \{\s+font-size: max\(calc\(0?\.3 \* var\(--t\)\), 12px\);\s+\}/,
      'the title at 12 px (was 16)',
    );
    assert.match(
      phone,
      /\.combat-metrics__row > \.uthumb \{\s+width: max\(0?\.5rem, 24px\);\s+height: max\(0?\.5rem, 24px\);\s+\}/,
      '24 px thumbs (was 30)',
    );
    assert.match(
      phone,
      /\.combat-metrics__scopes button \{\s+min-height: 36px;\s+padding: 2px 5px;\s+\}/,
      '36 px still-tappable tabs (was 44)',
    );
    assert.match(
      phone,
      /\.combat-metrics__close \{\s+width: max\(0?\.3rem, 36px\);\s+height: max\(0?\.3rem, 36px\);\s+min-width: 36px;\s+min-height: 36px;\s+\}/,
      'the close button shrinks with them, overriding the generic 44 px minimum',
    );
  });

  test('every font-size in the block still reads --t, so 设置 → 文字大小 lifts the card', () => {
    const sizes = [...phone.matchAll(/font-size:([^;}]*)/g)].map((m) => m[1]);
    assert.ok(sizes.length >= 7, `expected the block to size its text, found ${sizes.length}`);
    for (const value of sizes) assert.match(value, /var\(--t\)/, `font-size:${value.trim()} must read --t`);
  });

  test('the override wins the cascade: it comes after the coarse-pointer 44 px rule and the ≤460 px layout block', () => {
    const coarse = CSS.indexOf('@media (pointer: coarse), (any-pointer: coarse) {');
    const short = CSS.indexOf('@media (max-height: 460px) {');
    assert.ok(coarse >= 0 && short >= 0);
    const touchMin = CSS.search(
      /\.combat-metrics__close,\s*\.combat-metrics__scopes button \{\s*min-height: 44px;\s*\}/,
    );
    const shortMicro = CSS.search(/\.combat-metrics__micro \{\s*display: none;\s*\}/);
    assert.ok(touchMin >= 0 && at > touchMin, 'after the 44 px touch minimum, or min-height would win');
    assert.ok(shortMicro >= 0 && at > shortMicro, 'after the ≤460 px block, whose padding-top would otherwise win');
  });

  test('desktop and tablet keep the ported sizes', () => {
    assert.match(
      CSS,
      /\.combat-metrics \{\n(?:.*\n)*?\s*width: min\(\s*max\(5\.2rem, 340px\)/,
      'the base card is still 340 px',
    );
    assert.match(
      CSS,
      /\.combat-metrics \{\n(?:.*\n)*?\s*font-size: max\(calc\(0?\.14 \* var\(--t\)\), 12px\);/,
      'the base body text is still 12 px',
    );
    assert.match(
      CSS,
      /\.combat-metrics__row > \.uthumb \{\s+width: max\(0?\.42rem, 30px\);\s+height: max\(0?\.42rem, 30px\);\s+\}/,
      'the base thumb is still 30 px',
    );
  });
});
