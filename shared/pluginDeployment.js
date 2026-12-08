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
