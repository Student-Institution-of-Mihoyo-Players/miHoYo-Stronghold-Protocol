import { t } from '../../../shared/i18n.js';

// Only compact HSR records carry basicCombat, including the temporary test roster.
export const hasCombatRole = (c) => !!c?.basicCombat;

export function attackLabel(kind) {
  if (kind === 'none') return t('不攻击');
  return kind === 'heal' ? t('治疗') : kind === 'melee' ? t('近战') : t('远程');
}

export function damageLabel(type) {
  return type === 'arts' ? t('法术') : type === 'heal' ? t('治疗') : t('物理');
}

export function combatLabel(c) {
  if (c.attackKind === 'none' || c.basicCombat?.noAttack) return t('不攻击');
  return [attackLabel(c.attackKind === 'heal' ? 'ranged' : c.attackKind), damageLabel(c.dmgType)].join(' · ');
}

export function placementLabel(c) {
  const tiles = c.position === 'MELEE' ? t('仅地面') : [t('地面'), t('高台')].join(' / ');
  return c.attackKind === 'heal' || c.attackKind === 'none' || c.basicCombat?.noAttack
    ? tiles
    : [tiles, c.canHitFly ? t('可对空') : t('不可对空')].join(' · ');
}

export function matchesRole(c, f) {
  if (f.prof) return !hasCombatRole(c) && c.profession === f.prof;
  if (!f.attack && !f.damage) return true;
  if (!hasCombatRole(c)) return false;
  if (c.attackKind === 'none' || c.basicCombat.noAttack) return f.attack === 'none' && !f.damage;
  return (!f.attack || c.attackKind === f.attack) && (!f.damage || c.dmgType === f.damage);
}
