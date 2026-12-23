import { blankTrial, maximumTrial, trialNumber } from '../../../shared/rosterTrial.js';
import { html } from './components.js';
import { data } from '../data.js';
import { useState } from '../../vendor/hooks.module.js';

const metrics = [
  ['layers', '新增层', '#58dbbf'],
  ['refreshes', '刷新', '#80baff'],
  ['income', '收入', '#eac36a'],
];
const special = { 29: '范围内击破', 34: '列车发车与阿哈时刻触发合计', 40: '自身击破', 55: '对峙目标击破或倒下' };
const fmt = (n) => Number(n.toFixed(1));
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
function ratio(n, d) {
  return d ? fmt(n / d) : '—';
}
function download(rows) {
  const text = [
    '回合,状态,新增永久层,战斗层,运营层,主动刷新,到账收入',
    ...rows.map((r) =>
      [r.round, r.done ? '已结算' : '未结算', r.layers, r.combat, r.layers - r.combat, r.refreshes, r.income].join(','),
    ),
  ].join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }));
  link.download = '运营历史.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function History({ rows, last }) {
  const [range, setRange] = useState(0);
  const end = Math.max(1, last);
  const cut = Math.ceil(end / 3),
    cut2 = Math.ceil((2 * end) / 3);
  const periods = [
    [1, end, '全局'],
    [1, cut, '前期'],
    [cut + 1, cut2, '中期'],
    [cut2 + 1, end, '后期'],
  ];
  const [lo, hi] = periods[range];
  const selected = rows.filter((r) => r.round >= lo && r.round <= hi);
  const done = selected.filter((r) => r.done);
  const layers = sum(done, 'layers'),
    income = sum(done, 'income'),
    rolls = sum(done, 'refreshes');
  const max = metrics.map(([key]) => Math.max(1, ...rows.map((r) => r[key])));
  return html`<details class="trial-box">
 <summary>运营历史 · ${rows.filter((r) => r.done).length} 回合已结算</summary>
 <div class="trial-tabs">${periods.map(([, , label], i) => html`<button type="button" key=${label} aria-pressed=${range === i} onClick=${() => setRange(i)}>${label}</button>`)}</div>
 <div class="trial-note">第 ${lo}–${hi} 回合 · 仅统计已结算回合</div>
 <div class="trial-kpis"><span>层 / 回合<b>${ratio(layers, done.length)}</b></span><span>层 / 刷新<b>${ratio(layers, rolls)}</b></span><span>层 / 收入<b>${ratio(layers, income)}</b></span></div>
 <div class="trial-note">新增 ${layers} 层（战斗 ${sum(done, 'combat')}） · 刷新 ${rolls} 次 · 收入 ${income}</div>
 <div class="trial-chart"><div class="trial-bars"><span>回合</span>${metrics.map(([, label, color]) => html`<b style=${{ color }}>${label}</b>`)}</div>
 ${selected
   .slice()
   .reverse()
   .map(
     (r) =>
       html`<div class="trial-bars" title=${'战斗 ' + r.combat + ' 层，运营 ' + (r.layers - r.combat) + ' 层'}><span>${r.round}${r.done ? '' : '*'}</span>${metrics.map(([key, label, color], i) => html`<span class="trial-bar" aria-label=${label + r[key]}><i style=${{ background: color, width: (100 * r[key]) / max[i] + '%' }}></i><strong>${r[key]}</strong></span>`)}</div>`,
   )}
 </div>
 <div class="trial-note">* 未结算。各列独立刻度。刷新包含免费主动刷新，收入含出售，排除直接改钱、改层。比值为区间总量之比。</div>
 <div class="testconsole__row"><button type="button" onClick=${() => download(rows)}>导出全局 CSV</button></div>
 </details>`;
}
export function TrialPanel({ pub, mine, send, edits, setEdits }) {
  const [busy, setBusy] = useState(false);
  const board = (mine?.board ?? [])
    .map((x) => (x.piece ? { ...x.piece, row: x.row, col: x.col } : x))
    .filter((p) => p.kind === 'chess')
    .map((p) => {
      const c = data.get('chess')?.[p.id];
      return {
        ...p,
        name: data.localeName(c?.name ?? p.id),
        rank: p.golden ? 2 : 1,
        num: trialNumber(c?.charId),
        equipped: !!p.items?.length,
      };
    });
  const inputs = board.map((p) => edits[p.uid] ?? mine.trialRows?.find((x) => x.uid === p.uid) ?? blankTrial(p.uid));
  const replace = (list) => setEdits((old) => ({ ...old, ...Object.fromEntries(list.map((x) => [x.uid, x])) }));
  const valid = pub.phase === 'PREP' && pub.round !== pub.bossRound && pub.round !== pub.hiddenRound && mine?.alive;
  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await send('winRound', { trialRound: pub.round, trial: inputs });
    } finally {
      setBusy(false);
    }
  };
  return html`<section class="trial-tools">
 <details class="trial-box">
 <summary>模拟战斗 · 上场 ${board.length} 人</summary>
 <div class="trial-note">仅普通回合备战期可用，模拟房主阵容，全队获胜。按棋子保留设置，新棋子默认 0 次、存活。击杀不发赏金。</div>
 <div class="trial-grid"><span>角色</span><span>击杀</span><span>技能</span><span>特殊</span><span>存活</span>
 ${board.map((p, i) => {
   const entry = inputs[i];
   const edit = (key, value) => replace([{ ...entry, [key]: value }]);
   const title = p.name + (p.golden ? ' ★' : '');
   return html`<span class="trial-name" title=${title}>${title}</span>${['kills', 'skills', 'special'].map(
     (field, j) =>
       html`<input type="number" min="0" max="999" step="1" inputmode="numeric" disabled=${j === 2 && !special[p.num]} aria-label=${title + ['击杀次数', '技能次数', '特殊次数'][j]} title=${j === 2 ? special[p.num] : title} value=${entry[field]} onFocus=${(e) => e.target.select()} onInput=${(
         e,
       ) => {
         const n = Math.min(999, Math.max(0, Math.trunc(Number(e.target.value) || 0)));
         if (e.target.value !== '') e.target.value = String(n);
         edit(field, n);
       }} onBlur=${(e) => {
         if (!e.target.value) e.target.value = '0';
       }}/>`,
   )}<input type="checkbox" aria-label=${title + '存活'} checked=${entry.alive} onChange=${(e) => edit('alive', e.target.checked)}/>`;
 })}
 </div>
 ${board.filter((p) => special[p.num]).map((p) => html`<div class="trial-note">${p.name} · ${special[p.num]}</div>`)}
 <div class="trial-note">一键最大会重填全队次数并勾选存活，不改变羁绊激活和站位。可再手动调整。</div>
 <div class="testconsole__row"><button type="button" onClick=${() => replace(maximumTrial(board))}>一键最大叠层</button>
 <button type="button" onClick=${() => replace(board.map((p) => blankTrial(p.uid)))}>重置</button>
 <button type="button" disabled=${busy || !valid} onClick=${submit}>模拟并获胜</button></div>
 </details>
 <${History} rows=${mine?.trialHistory ?? []} last=${(pub.bossRound ?? pub.lastRound + 1) - 1}/>
 </section>`;
}
