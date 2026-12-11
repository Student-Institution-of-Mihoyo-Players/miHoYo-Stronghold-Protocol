// shared/itemRules.js — item restrictions the official text states and the match enforces.
// Pure ESM: the data build, the server and the browser share one predicate.

/** Official per-form equipment capacity; ordinary records inherit the mode's default (normally 2). */
export function equipmentCapacity(rec, fallback = 2) {
  const slots = rec?.equipSlotNum;
  if (Number.isInteger(slots) && slots > 0) return slots;
  return Number.isInteger(fallback) && fallback > 0 ? fallback : 2;
}
