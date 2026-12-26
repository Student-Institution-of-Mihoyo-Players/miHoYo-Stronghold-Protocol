import { test } from 'node:test';
import assert from 'node:assert/strict';
import { miracles } from '../../server/match/elationCards.js';
import { miracleText } from '../../public/js/ui/miracleText.js';

test('Miracle Log and shop have localized titles and effects for every card', () => {
  for (const card of miracles) {
    const { name, description, nameEn, descriptionEn } = card;
    assert.deepEqual(miracleText(card, 'zh'), { name, description });
    assert.deepEqual(miracleText(card, 'en'), { name: nameEn, description: descriptionEn });
    for (const lang of ['zh-TW', 'ko', 'ja']) {
      const localized = miracleText({ id: card.id }, lang);
      assert.ok(localized.name && localized.description, card.id + ' ' + lang);
      assert.deepEqual(miracleText(card, lang), localized);
    }
  }
});
