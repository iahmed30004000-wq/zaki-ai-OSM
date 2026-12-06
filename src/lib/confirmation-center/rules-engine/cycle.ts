import { slotsOf, type Action, type CycleSlot } from './model';
import type { Effect } from './resolve';

/**
 * ═════════════════════════════════════════════════════════════════
 * THE CYCLE (P2, «التأكيد») — pure. The owner names lanes (a name, a basket, how many orders in its turn, the condition that makes an order belong to it) and the
 * order they come in; the cycle is the loop over them: «٣ من الجديد، ٢ من المؤجّل، ١ من لا رد…». The code knows no lane: every name, number and basket is DATA of a rule.
 *
 * WHERE SHE IS in the loop is not stored: it is REPLAYED from today's history lines of hers (each pull the engine dealt through a cycle writes `engine.cycle = {rule, slot}`),
 * so a day that starts empty starts at the first lane, a restart or a second server finds the same place, and nothing needs a migration.
 *
 * A lane with nothing to give is passed over — the pull tries the next one — and what was dealt from a later lane is what the replay then counts: the cycle never stalls
 * and never leaves a girl idle while any lane has an order (the property the owner asked for).
 * ═════════════════════════════════════════════════════════════════
 */

/** What a pull's history line says about the cycle: the rule whose cycle dealt it and the lane (index) it was dealt from. */
export interface CycleMark {
  rule: string;
  slot: number;
}

export const cycleMarkOf = (metadata: string | null): CycleMark | null => {
  try {
    const parsed: unknown = metadata ? JSON.parse(metadata) : null;
    const engine = parsed && typeof parsed === 'object' ? (parsed as { engine?: { cycle?: unknown } }).engine : undefined;
    const mark = engine?.cycle;
    if (!mark || typeof mark !== 'object') return null;
    const { rule, slot } = mark as { rule?: unknown; slot?: unknown };
    return typeof rule === 'string' && typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 ? { rule, slot } : null;
  } catch {
    return null;
  }
};

/** The cycle that has the last word: the strongest layer's (the resolver hands the effects weakest first). */
export interface ActiveCycle {
  ruleId: string;
  slots: CycleSlot[];
}

export function activeCycle(effects: readonly Effect[]): ActiveCycle | null {
  const last = effects.filter((e) => e.action.action === 'CYCLE').at(-1);
  return last ? { ruleId: last.ruleId, slots: slotsOf(last.action) } : null;
}

/** «توأم الطلب يلحق السحب»: the strongest rule's word; no rule that speaks of it = on, as the pull has always been. */
export function twinsFollow(effects: readonly Effect[]): boolean {
  const last = effects.filter((e) => e.action.action === 'TWINS').at(-1);
  return last ? (last.action as Action).on !== false : true;
}

/**
 * Where she stands: the lane whose turn it is and how many she has had from it. `marks` are today's, oldest first. A pull from a lane other than the one whose turn
 * it was (the turn's lane was empty) moves the loop to that lane — what she was dealt is what the cycle remembers. Marks of another rule, or of a lane the rule no longer has, are ignored.
 */
export function cyclePosition(marks: readonly CycleMark[], cycle: ActiveCycle): { slot: number; served: number } {
  let slot = 0;
  let served = 0;
  const n = cycle.slots.length;
  for (const mark of marks) {
    if (mark.rule !== cycle.ruleId || mark.slot >= n) continue;
    if (mark.slot !== slot) {
      slot = mark.slot;
      served = 0;
    }
    served++;
    if (served >= cycle.slots[slot].take) {
      slot = (slot + 1) % n;
      served = 0;
    }
  }
  return { slot, served };
}

/** The lanes in the order the pull tries them now: hers first, then each next one round the loop, once. */
export const cycleOrder = (n: number, from: number): number[] => Array.from({ length: n }, (_, i) => (from + i) % n);
