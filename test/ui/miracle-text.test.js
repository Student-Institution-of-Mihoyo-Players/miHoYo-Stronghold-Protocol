import { readFileSync } from 'node:fs';
import { setLang, setMessages } from '../../shared/i18n.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { miracles } from '../../server/match/elationCards.js';
import { miracleText } from '../../public/js/ui/miracleText.js';

test('Miracle Log and shop have localized titles and effects for every card', (t) => {
  t.after(() => setLang('zh'));
  for (const lang of ['zh', 'en', 'zh-TW', 'ko', 'ja']) {
    const dict =
      lang === 'zh'
        ? {}
        : JSON.parse(readFileSync(new URL('../../public/i18n/' + lang + '.json', import.meta.url), 'utf8'));
    if (lang !== 'zh') setMessages(lang, dict);
    setLang(lang);
    for (const card of miracles) {
      const { name, description, nameEn, descriptionEn } = card;
      const actual = miracleText(card);
      assert.ok(actual.name && actual.description, card.id + ' ' + lang);
      assert.deepEqual(
        actual,
        lang === 'zh'
          ? { name, description }
          : lang === 'en'
            ? { name: nameEn, description: descriptionEn }
            : { name: dict[name], description: dict[description] },
        card.id + ' ' + lang,
      );
    }
  }
});
