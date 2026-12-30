import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { html, Icon, useTicker } from './components.js';
import { UnitThumb } from './gameComponents.js';
import { battleRunner } from '../battle/runner.js';
import { t, tc, N_ } from '../../../shared/i18n.js';
import { combatMetricsLayout } from './combatMetricsLayout.js';

/** Part labels, in the order metrics.js lists them. `slot` is the colour (screens/game.css); `other` is the neutral. */
const part = (id, label, slot) => Object.freeze({ id, label, slot });
const OTHER = part('other', N_('stat::其他'), 'other');
/** The damage tag categories of the design archive's formulas page, after the engine's own damage type. */
const CATEGORIES = Object.freeze([
  {
    id: 'type',
    label: N_('stat::类型'),
    parts: [
      part('phys', N_('物理'), 'phys'),
      part('arts', N_('法术'), 'arts'),
      part('elemental', N_('元素'), 'elemental'),
      // the engine's `true` only skips DEF and RES (Break uses it as well); True DMG proper is in 机制
      part('true', N_('stat::其他'), 'other'),
    ],
  },
  {
    id: 'route',
    label: N_('stat::途径'),
    parts: [
      part('basic', N_('stat::普攻'), 's1'),
      part('skill', N_('技能'), 's2'),
      part('talent', N_('天赋'), 's3'),
      OTHER,
    ],
  },
  {
    id: 'origin',
    label: N_('stat::来源'),
    parts: [
      part('character', N_('stat::角色'), 's1'),
      part('summon', N_('召唤物'), 's2'),
      part('bond', N_('stat::羁绊'), 's3'),
      OTHER,
    ],
  },
  {
    id: 'reach',
    label: N_('stat::攻击方式'),
    parts: [part('melee', N_('近战'), 's1'), part('ranged', N_('远程'), 's2'), OTHER],
  },
  {
    id: 'mechanic',
    label: N_('stat::机制'),
    parts: [
      part('normal', N_('普通'), 's1'),
      part('dot', N_('stat::持续'), 's2'),
      part('break', N_('stat::击破'), 's3'),
      part('superBreak', N_('stat::超击破'), 's4'),
      part('elation', N_('stat::欢愉'), 's5'),
      part('true', N_('真实'), 's6'),
      part('hpLoss', N_('生命流失'), 's7'),
    ],
  },
]);
const HEALING_PARTS = Object.freeze([part('heal', N_('治疗'), 's3'), part('regen', N_('stat::生命回复'), 's6')]);
/** 伤害 / 治疗 / 受击: `rate` is the per-second field combineCombat puts on a row. */
const MODES = Object.freeze([
  { id: 'damage', label: N_('伤害'), total: N_('总伤害'), rate: 'dps', unit: 'DPS', split: true },
  { id: 'healing', label: N_('治疗'), total: N_('总治疗'), rate: 'hps', unit: 'HPS', split: false },
  { id: 'taken', label: N_('stat::受击'), total: N_('总受击量'), rate: 'tps', unit: 'DTPS', split: true },
]);
/** The view last used, kept while the page is open: closing the panel does not reset it. */
const lastView = { mode: 'damage', category: 'type' };
/** A table label: `stat::X` is the message X in the context `stat` (short tag names other screens word differently). */
const text = (label) => {
  const at = label.indexOf('::');
  return at < 0 ? t(label) : tc(label.slice(0, at), label.slice(at + 2));
};
const number = (n) => Math.round(n || 0).toLocaleString('zh-CN');
const rate = (n) => (n || 0).toLocaleString('zh-CN', { maximumFractionDigits: 1 });
const share = (n, total) =>
  total > 0 ? `${((n / total) * 100).toLocaleString('zh-CN', { maximumFractionDigits: 1 })}%` : '0%';

/** A modeless panel: the battlefield stays visible and keeps playing. Mounted only while open. */
export function CombatMetricsPanel({ myId, onClose, runner = battleRunner }) {
  const [scope, setScope] = useState('battle');
  const [view, setView] = useState(() => ({ ...lastView }));
  const changeView = (patch) => {
    Object.assign(lastView, patch);
    setView({ ...lastView });
  };
  const closeRef = useRef(null);
  const panelRef = useRef(null);
  useTicker(250);
  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key !== 'Escape' || document.querySelector('.modal, .guide')) return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, []);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const corner = panel?.parentElement;
    const viewport = window.visualViewport;
    const measure = () => {
      if (!panel || !corner) return;
      const rect = corner.getBoundingClientRect();
      const rootStyle = getComputedStyle(document.documentElement);
      const layout = combatMetricsLayout({
        cornerTop: rect.top,
        cornerBottom: rect.bottom,
        viewportHeight: viewport?.height || window.innerHeight,
        viewportTop: viewport?.offsetTop || 0,
        rem: parseFloat(rootStyle.fontSize) || 40,
        safeTop: parseFloat(rootStyle.getPropertyValue('--sa-t')) || 0,
        safeBottom: parseFloat(rootStyle.getPropertyValue('--sa-b')) || 0,
      });
      panel.style.setProperty('--combat-corner-height', `${rect.height || 44}px`);
      panel.style.setProperty('--combat-available-height', `${layout.availableHeight}px`);
      panel.style.setProperty('--combat-viewport-height', `${layout.viewportSpace}px`);
      panel.style.setProperty('--combat-viewport-top', `${layout.viewportPanelTop}px`);
      panel.dataset.viewportDocked = String(layout.viewportDocked);
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (corner) observer?.observe(corner);
    window.addEventListener('resize', measure);
    viewport?.addEventListener('resize', measure);
    viewport?.addEventListener('scroll', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      viewport?.removeEventListener('resize', measure);
      viewport?.removeEventListener('scroll', measure);
    };
  }, []);
  const result = (myId ? runner?.combatMetrics({ scope, ownerId: myId }) : null) || { rows: [], split: {} };
  const mode = MODES.find((m) => m.id === view.mode);
  // 来源 is about the player's own sources: every hit taken is an enemy's, so 受击 does not offer it
  const categories = CATEGORIES.filter((c) => mode.id === 'damage' || c.id !== 'origin');
  const category = categories.find((c) => c.id === view.category) || categories[0];
  const parts = mode.split ? category.parts : HEALING_PARTS;
  const valuesOf = (item) => (mode.split ? item.split?.[mode.id]?.[category.id] : item.split?.healing) || {};
  const total = result[mode.id] || 0;
  const totals = valuesOf(result);
  // metrics.js sorts by damage; the other two views rank by their own number
  const rows = [...result.rows].sort((a, b) => b[mode.id] - a[mode.id]);
  // every row is the same player's, so they share one battle time and their rates add up
  const totalRate = rows.reduce((n, r) => n + (r[mode.rate] || 0), 0);
  const maximum = Math.max(1, ...rows.map((r) => r[mode.id]));
  const tabs = (
    label,
    list,
    current,
    pick,
  ) => html`<div class="combat-metrics__scopes" role="group" aria-label=${label}>
    ${list.map(
      ([id, name]) =>
        html`<button type="button" key=${id} aria-pressed=${current === id} onClick=${() => pick(id)}>${name}</button>`,
    )}
  </div>`;
  return html`<section ref=${panelRef} id="combat-metrics-panel" class="combat-metrics brackets" role="dialog" aria-label=${t('作战统计')}
      onKeyDown=${(e) => {
        if (e.key === 'Escape') onClose();
        e.stopPropagation();
      }}>
    <header class="combat-metrics__head">
      <div><span class="combat-metrics__micro">COMBAT ANALYSIS</span><h2>${t('作战统计')}</h2></div>
      <button ref=${closeRef} type="button" class="combat-metrics__close" aria-label=${t('关闭作战统计')} onClick=${onClose}><${Icon} name="close" /></button>
      <div class="combat-metrics__tools">
        ${tabs(
          t('统计范围'),
          [
            ['battle', t('当前战斗')],
            ['match', t('本局累计')],
            ['last', t('上一场战斗')],
          ],
          scope,
          setScope,
        )}
        ${tabs(
          t('统计内容'),
          MODES.map((m) => [m.id, text(m.label)]),
          mode.id,
          (id) => changeView({ mode: id }),
        )}
        ${
          mode.split
            ? tabs(
                t('标签分类'),
                categories.map((c) => [c.id, text(c.label)]),
                category.id,
                (id) => changeView({ category: id }),
              )
            : null
        }
      </div>
    </header>
    <div class="combat-metrics__body" tabindex="0">
    <div class="combat-metrics__totals">
      <span>${text(mode.total)} <b>${number(total)}</b></span>
      <span>${mode.unit} <b>${rate(totalRate)}</b></span>
    </div>
    <div class="combat-metrics__legend" aria-label=${t('占比图例')}>
      ${parts.map(
        (p) =>
          html`<span key=${p.id} class=${`combat-metrics__type combat-metrics__type--${p.slot}`}>${text(p.label)} <b>${share(totals[p.id], total)}</b></span>`,
      )}
    </div>
    <ol class="combat-metrics__list" tabindex="0" aria-label=${t('干员排行')}>
      ${
        rows.length
          ? rows.map((r, i) => {
              const amount = r[mode.id] || 0;
              const values = valuesOf(r);
              const present = parts.filter((p) => values[p.id] > 0);
              const description = present
                .map((p) => `${text(p.label)} ${number(values[p.id])} (${share(values[p.id], amount)})`)
                .join('，');
              return html`<li key=${r.key} class="combat-metrics__row">
          <span class="combat-metrics__rank">${String(i + 1).padStart(2, '0')}</span>
          <${UnitThumb} kind=${r.kind === 'token' ? 'token' : 'chess'} id=${r.defId} ownerId=${r.ownerId}
            rec=${r.picture?.charId ? { ...r.picture, name: r.name } : null} showTier=${false} size="sm" />
          <div class="combat-metrics__unit">
            <div class="combat-metrics__name"><b title=${r.name}>${r.name || r.defId}</b></div>
            <div class="combat-metrics__bar" role="img" aria-label=${description} title=${description}>
              ${present.map(
                (p) => html`<span key=${p.id} class=${`combat-metrics__segment combat-metrics__segment--${p.slot}`}
                style=${{ width: `${(values[p.id] / maximum) * 100}%` }}></span>`,
              )}
            </div>
            <div class="combat-metrics__values">
              <span><small>${text(mode.label)}</small><b>${number(amount)}</b></span>
              <span><small>${mode.unit}</small><b>${rate(r[mode.rate])}</b></span>
              <span><small>${tc('stat', '占比')}</small><b>${share(amount, total)}</b></span>
            </div>
            ${
              present.length > 1
                ? html`<div class="combat-metrics__parts" aria-hidden="true">${present.map(
                    (p) =>
                      html`<span key=${p.id} class=${`combat-metrics__type combat-metrics__type--${p.slot}`}>${text(p.label)} ${share(values[p.id], amount)}</span>`,
                  )}</div>`
                : null
            }
          </div>
        </li>`;
            })
          : html`<li class="combat-metrics__empty">${scope === 'last' ? t('暂无上一场战斗记录') : t('暂无本地战斗记录')}<br /><small>${scope === 'last' ? t('打完一场战斗后显示') : t('开始战斗后实时显示干员数据')}</small></li>`
      }
    </ol>
    <p class="combat-metrics__note">${t('仅统计自己 · 同名干员合并 · 召唤物计入所属干员')}<br />${t('只计实际扣血和有效治疗，护盾抵挡的部分不计；受击不含生命流失。每秒数值按自己的战斗秒数计算，刷新后重新累计。')}</p>
    </div>
  </section>`;
}
