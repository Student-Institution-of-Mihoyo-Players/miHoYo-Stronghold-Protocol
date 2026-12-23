export function deploymentForAttack(kind, fallback) {
  if (kind === 'melee') return 'MELEE';
  if (kind === 'ranged' || kind === 'heal') return 'RANGED';
  return fallback;
}

// Compact operator defaults. The caller scopes these to HSR plugins, never vanilla units or tokens.
export function hsrCombat(record, form, template = null) {
  const kind =
    template?.kind ??
    form.attackKind ??
    record.attackKind ??
    (record.dmgType === 'heal' ? 'heal' : record.position === 'RANGED' ? 'ranged' : 'melee');
  const canHitFly = record.canHitFly ?? kind === 'ranged';
  return {
    kind,
    position: template?.position ?? record.deploymentOverride ?? deploymentForAttack(kind, record.position),
    dmgType: form.dmgType ?? record.dmgType ?? template?.dmgType ?? (kind === 'heal' ? 'heal' : 'phys'),
    canHitFly,
    priority: record.targetPriority ?? (kind === 'ranged' && canHitFly ? 'fly' : null),
    basic: template?.basic ?? record.basicCombat ?? {},
  };
}
