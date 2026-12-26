import { t } from '../../../shared/i18n.js';

// The server sends source strings marked with N_ in elationCards.js.
export function miracleText(card) {
  return { name: t(card.name), description: t(card.description) };
}
