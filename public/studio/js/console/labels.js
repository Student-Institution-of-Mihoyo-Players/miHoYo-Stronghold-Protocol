// Labels for the studio console. Pure helpers so a test can check them without the page.
import { t } from '../../../../shared/i18n.js';

/** "(row,col)". An array's default join is "11,5", which reads as 115. */
export function devicePos(pos) {
  if (Array.isArray(pos) && pos.length >= 2) return `(${pos[0]},${pos[1]})`;
  return '()';
}

/** Module options for a form (its module records, in data order). */
export function moduleOptions(modules) {
  return (Array.isArray(modules) ? modules : []).filter((m) => m && typeof m.uniEquipId === 'string');
}

/** A mode record's name as the data overlay left it (lobby difficulty names are the same strings). */
export function modeOptionLabel(mode, id) {
  const name = typeof mode?.name === 'string' && mode.name ? mode.name : id || '';
  return `${name} · ${id || ''}`;
}

/** `S{n} · name` from a skill record the data overlay already localized. */
export function skillOptionName(skill) {
  const index = Number.isInteger(skill?.index) ? skill.index : 0;
  const name = typeof skill?.name === 'string' ? skill.name : '';
  return `S${index + 1} · ${name}`;
}

/** A module option's name. The raw uniEquipId is not a name. */
export function moduleOptionName(mod) {
  const id = typeof mod?.uniEquipId === 'string' ? mod.uniEquipId : '';
  const name = typeof mod?.name === 'string' && mod.name && mod.name !== id ? mod.name : '';
  return name || id;
}

/** Device checkbox text. `device.name` is the stage record's name after the data overlay. */
export function deviceOptionName(device) {
  const name = typeof device?.name === 'string' && device.name ? device.name : device?.key || '';
  return `${name} · ${devicePos(device?.pos)} · ${device?.alias || ''}`;
}

/** Stock left after placements of this owner and token. Never negative. */
export function tokenRemaining(slot, units) {
  const count = Number(slot?.count);
  const owner = slot?.ownerUid;
  const id = slot?.tokenId;
  const placed = (Array.isArray(units) ? units : []).filter(
    (u) => u && u.kind === 'token' && u.ownerUid === owner && u.tokenId === id,
  ).length;
  const left = (Number.isFinite(count) ? count : 0) - placed;
  return left > 0 ? left : 0;
}

/**
 * One route. Walks that share a path still differ by the #index; that index is the only distinguisher.
 * @param {{ motion?: string, start?: number[], end?: number[], checkpoints?: number[][] }} route
 * @param {number} index
 */
export function routeLabel(route, index) {
  const r = route || {};
  const pair = (p) => (Array.isArray(p) && p.length >= 2 ? `${p[0]},${p[1]}` : '');
  const cps = Array.isArray(r.checkpoints) ? r.checkpoints : [];
  const via = cps.length ? `${t('经由')} ${cps.map((p) => `(${pair(p)})`).join(' ')}` : t('直达');
  return `#${(index | 0) + 1} ${r.motion || ''} (${pair(r.start)}) → (${pair(r.end)}) · ${via}`;
}
