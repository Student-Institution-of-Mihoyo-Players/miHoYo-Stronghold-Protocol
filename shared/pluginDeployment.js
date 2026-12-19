import { recordId } from './plugins/dataUtils.js';
import { ruleOption } from './plugins/rules.js';

/** A plugin character's identity, or null when it is not subject to this rule. */
export function pluginDeploymentKey(rules, piece, getChess) {
  if (ruleOption(rules, 'pluginCharacterDeployment') !== 'onePerCharacter' || piece?.kind !== 'chess') return null;
  const charId = getChess(piece.id)?.charId;
  return recordId(charId, null, 'char_x') ? charId : null;
}

/** Check the board after the outgoing piece has left. */
export function duplicatePluginDeployment(rules, incoming, board, getChess, outgoingUid = null) {
  const key = pluginDeploymentKey(rules, incoming, getChess);
  return (
    key !== null &&
    [...board].some((piece) => piece.uid !== outgoingUid && pluginDeploymentKey(rules, piece, getChess) === key)
  );
}

// An operator-owned garrison may offer one extra membership at placement. Keep
// the order identical in the wheel, the authoritative move and the bot default.
export function deploymentBonds(chess, getGarrison, getBond) {
  for (const id of chess?.garrisonIds ?? []) {
    const g = getGarrison(id);
    const raw = g?.bbStr?.deploy_bonds;
    if (typeof raw !== 'string') continue;
    const choices = [
      ...new Set(raw.split(',').filter((b) => b.startsWith('bond_x_') && !chess.bonds.includes(b) && getBond(b))),
    ].slice(0, 4);
    const layers = g.bb?.deploy_layers;
    if (choices.length) return { choices, layers: Number.isInteger(layers) && layers > 0 ? Math.min(999, layers) : 0 };
  }
  return null;
}
