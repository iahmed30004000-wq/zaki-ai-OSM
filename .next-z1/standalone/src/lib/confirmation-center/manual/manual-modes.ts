import type { CenterSettings } from '../settings-model';

/**
 * MANUAL DISTRIBUTION — THE PURE HALF (stage 4, section 2.3 / 2.5 A5).
 *
 * Sub-mode A «المشرف بيوزّع»: the supervisor gives queue orders to an agent, or spreads the queue evenly.
 * Sub-mode B «البنات بيختاروا»: each agent picks her own order from the queue list.
 *
 * Nothing here reads a database. The doors (`manual-door.ts`) ask these functions what is open and how to spread.
 */

/** The «ليش» reason every manual assignment carries: the transfer's history line, the activity and the audit entry. */
export const MANUAL_ASSIGNMENT_REASON = 'manual assignment';

/** The most orders one request may move: a bound on the work, not a rule. */
export const MANUAL_BATCH_MAX = 100;

export interface ManualDoors {
  /** The supervisor may give queue orders to agents. Open in the manual mode, both sub-modes (a supervisor may always help). */
  assign: boolean;
  /** Agents may pick from the queue list. Open only in the manual mode, sub-mode B. */
  pick: boolean;
}

/** Which manual doors a store's saved settings open. Rules and AI modes open neither: their overrides are the board's. */
export function manualDoors(settings: Pick<CenterSettings, 'mode' | 'manualSubMode'>): ManualDoors {
  if (settings.mode !== 'MANUAL') return { assign: false, pick: false };
  return { assign: true, pick: settings.manualSubMode === 'AGENTS_PICK' };
}

export interface SpreadAgent {
  id: string;
  /** How many more orders may carry her name: the hand limit and the no-attempt cap, whichever is smaller. */
  room: number;
}

export interface SpreadPlan {
  /** order id → agent id, in the order the orders were given. */
  gives: { orderId: string; agentId: string }[];
  /** Orders no agent has room for. They stay in the queue. */
  left: string[];
}

/**
 * «وزّع الطابور بالتساوي»: one order at a time to the agent who holds the fewest after what she was already given,
 * ties by the order the agents are listed. An agent with no room gets nothing; what nobody has room for stays in the queue.
 * `inHand` is what each agent already holds, so a colleague with a full desk is not given more just to even out.
 */
export function spreadEvenly(orderIds: readonly string[], agents: readonly (SpreadAgent & { inHand: number })[]): SpreadPlan {
  const load = new Map(agents.map((a) => [a.id, a.inHand]));
  const room = new Map(agents.map((a) => [a.id, Math.max(0, a.room)]));
  const gives: SpreadPlan['gives'] = [];
  const left: string[] = [];
  for (const orderId of orderIds) {
    let best: string | null = null;
    for (const a of agents) {
      if ((room.get(a.id) ?? 0) <= 0) continue;
      if (best === null || (load.get(a.id) ?? 0) < (load.get(best) ?? 0)) best = a.id;
    }
    if (best === null) {
      left.push(orderId);
      continue;
    }
    gives.push({ orderId, agentId: best });
    load.set(best, (load.get(best) ?? 0) + 1);
    room.set(best, (room.get(best) ?? 0) - 1);
  }
  return { gives, left };
}

/** Room left on a desk, from the same counts the pull asks (`ownedCounts`), the hand limit and the no-attempt cap. Never negative. */
export function roomOf(counts: { total: number; heldForHer?: number; withoutAttempt: number }, handLimit: number, withoutAttemptCap: number): number {
  const byHand = handLimit - (counts.total + (counts.heldForHer ?? 0));
  const byAttempt = withoutAttemptCap - counts.withoutAttempt;
  return Math.max(0, Math.min(byHand, byAttempt));
}
