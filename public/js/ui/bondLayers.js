// 叠层详情 of the bond popup (ui/bondStrip.js): which sources gave a bond its layers. The numbers are the server's book
// (m.private `layerSources`, shared/layerSources.js) plus the running battle's own (ui/watchBonds.js popupView `sources`).

import { useState } from '../../vendor/hooks.module.js';
import { html } from './components.js';
import { BondGlyph, UnitThumb } from './gameComponents.js';
import { data } from '../data.js';
import { t, tc } from '../../../shared/i18n.js';

const TABLES = { chess: 'chess', token: 'tokens', item: 'items', band: 'bands', bond: 'bonds', temp: 'bonds' };

/** A 机变 card's id is its effect id (server/match/choices.js); choices.json keeps the cards by family. */
const choiceName = (id, lookup) =>
  lookup('effects', id)?.name ||
  Object.values(data.get('choices')?.cards || {})
    .flatMap((list) => (Array.isArray(list) ? list : []))
    .find((card) => card?.effectId === id)?.name;
const kindText = (kind) =>
  kind === 'chess'
    ? t('干员')
    : kind === 'token'
      ? t('召唤物')
      : kind === 'item'
        ? t('装备')
        : kind === 'band'
          ? t('策略')
          : kind === 'bond'
            ? t('盟约')
            : kind === 'choice'
              ? t('机变')
              : kind === 'temp'
                ? t('盟约（本场临时）')
                : '';

/**
 * Rows of the list, most layers first. The normal and elite form of one operator (or item) share a name and a row; what
 * the shown count holds beyond the known sources is 其他.
 * @param {Record<string, number>|null|undefined} parts { [sourceKey]: layers } @param {number} total the shown count
 * @param {(table: string, id: string) => any} [lookup]
 */
export function layerSourceRows(parts, total, lookup = (table, id) => data.lookup(table, id)) {
  const rows = new Map();
  let known = 0;
  let other = 0;
  for (const [key, n] of Object.entries(parts || {})) {
    if (!(n > 0)) continue;
    known += n;
    const at = key.indexOf(':');
    const kind = at < 0 ? key : key.slice(0, at);
    const id = at < 0 ? '' : key.slice(at + 1);
    const name =
      kind === 'test'
        ? t('测试')
        : kind === 'choice'
          ? choiceName(id, lookup)
          : TABLES[kind]
            ? lookup(TABLES[kind], id)?.name
            : null;
    if (!name) {
      other += n;
      continue;
    }
    const slot = `${kind}:${name}`;
    const row = rows.get(slot);
    if (row) row.n += n;
    else rows.set(slot, { key: slot, kind, id, name, n });
  }
  other += Math.max(0, (Number(total) || 0) - known);
  const list = [...rows.values()].sort((a, b) => b.n - a.n);
  if (other > 0) list.push({ key: 'other', kind: 'other', id: '', name: tc('layer-source', '其他'), n: other });
  return list;
}

const percent = (n, total) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);

function SourceIcon({ kind, id, name, ownerId }) {
  if (kind === 'bond' || kind === 'temp') return html`<${BondGlyph} bondId=${id} />`;
  if (kind === 'chess' || kind === 'token' || kind === 'item')
    return html`<${UnitThumb} kind=${kind} id=${id} ownerId=${ownerId} size="sm" showTier=${false} title=${name} />`;
  return html`<i class="blayers__dot" aria-hidden="true"></i>`;
}

/** The button and, once pressed, the list. Its own component, so the popup itself holds no state. */
export function LayerSources({ parts, total, ownerId }) {
  const [open, setOpen] = useState(false);
  const rows = open ? layerSourceRows(parts, total) : [];
  const sum = rows.reduce((n, r) => n + r.n, 0);
  return html`<section class="blayers">
    <button type="button" class="blayers__btn" aria-expanded=${open} data-testid="bond-layer-sources" onClick=${() => setOpen(!open)}>
      <span>${t('叠层详情')}</span><b class="num">${total}</b><i aria-hidden="true">${open ? '−' : '+'}</i>
    </button>
    ${
      open
        ? rows.length
          ? html`<ul class="blayers__list">
        ${rows.map(
          (r) => html`<li key=${r.key} data-source=${r.key}>
          <span class="blayers__icon"><${SourceIcon} ...${r} ownerId=${ownerId} /></span>
          <span class="blayers__name">${r.name}<small>${kindText(r.kind)}</small></span>
          <b class="num">+${r.n}</b><small class="num blayers__pct">${percent(r.n, sum)}%</small>
          <span class="blayers__bar" aria-hidden="true"><i style=${{ width: `${percent(r.n, sum)}%` }}></i></span>
        </li>`,
        )}
      </ul>`
          : html`<p class="blayers__empty">${t('本局还没有叠加过层数')}</p>`
        : null
    }
  </section>`;
}
