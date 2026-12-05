import { SHARED, type BucketKey } from './registry';
import type { Effect } from './resolve';

/**
 * THE MOVE CHAINS (RE5b-3) — ONE function that the pull, the rule card and «افحص موظفة» all read.
 * `edges` are the (from → to) hops the layers say, weakest first: for each `from` the STRONGEST layer has the last word (the later edge wins). A hop is then followed
 * on to its FINAL basket (a→b, b→c ⇒ a and b are both dealt in c's slot). Pure: the order of the rule arrays changes nothing but the «weakest first» order the resolver
 * already fixes. A loop (a→b→a, or longer) is no chain: it is reported with its path, and nothing in it is moved.
 * Only SHARED buckets she is already dealt count (`hers`): a basket outside her baskets breaks the chain there — the part before it still moves, nothing opens a basket.
 */
export interface MoveChain {
  /** The baskets from the first to the final one, e.g. [NO_ANSWER_DUE, DEFERRED_DUE, NEW]. */
  path: BucketKey[];
  from: BucketKey;
  final: BucketKey;
}
export interface MoveChains {
  /** from → its final basket, for every basket that actually moves. */
  finalOf: Partial<Record<BucketKey, BucketKey>>;
  /** One chain per `from` that moves (a chain that is a part of a longer one is still listed from its own start). */
  chains: MoveChain[];
  /** The loop found, as a closed path [a, b, a]; null when none. */
  cycle: BucketKey[] | null;
}

const isShared = (b: string): boolean => (SHARED as readonly string[]).includes(b);

export function moveChains(edges: readonly { from: BucketKey; to: BucketKey }[], hers?: readonly BucketKey[]): MoveChains {
  const next = new Map<BucketKey, BucketKey>();
  for (const e of edges) if (e.from !== e.to && isShared(e.from) && isShared(e.to)) next.set(e.from, e.to);
  const ok = (b: BucketKey) => !hers || hers.includes(b);
  const finalOf: Partial<Record<BucketKey, BucketKey>> = {};
  const chains: MoveChain[] = [];
  let cycle: BucketKey[] | null = null;
  for (const from of [...next.keys()].filter(ok)) {
    const path: BucketKey[] = [from];
    let at = from;
    let looped = false;
    while (next.has(at)) {
      const to = next.get(at) as BucketKey;
      if (path.includes(to)) {
        looped = true;
        cycle ??= [...path.slice(path.indexOf(to)), to];
        break;
      }
      if (!ok(to)) break;
      path.push(to);
      at = to;
    }
    if (looped || path.length < 2) continue;
    finalOf[from] = at;
    chains.push({ path, from, final: at });
  }
  // A loop anywhere in the edges is still reported (even when she holds none of it), so the door can refuse it.
  if (!cycle) {
    for (const start of next.keys()) {
      const seen: BucketKey[] = [start];
      let at = start;
      while (next.has(at)) {
        const to = next.get(at) as BucketKey;
        if (seen.includes(to)) {
          cycle = [...seen.slice(seen.indexOf(to)), to];
          break;
        }
        seen.push(to);
        at = to;
      }
      if (cycle) break;
    }
  }
  if (cycle) for (const c of [...chains]) if (c.path.some((b) => (cycle as BucketKey[]).includes(b))) { delete finalOf[c.from]; chains.splice(chains.indexOf(c), 1); }
  return { finalOf, chains, cycle };
}

/** The hops the MOVE effects say, weakest first (effects arrive weakest first). */
export const moveEdges = (effects: readonly Effect[]): { from: BucketKey; to: BucketKey }[] =>
  effects.filter((e) => e.action.action === 'MOVE').map((e) => ({ from: String(e.action.from) as BucketKey, to: String(e.action.to) as BucketKey }));

/** What moves for HER now: every `from` that reaches a final basket through baskets she is already dealt (`buckets`). Nothing is written to any order. */
export const movesOf = (effects: readonly Effect[], buckets: readonly BucketKey[]): MoveChains => moveChains(moveEdges(effects), buckets);


/** The short noun of a basket inside a chain sentence. */
export const MOVE_NOUN: Partial<Record<BucketKey, string>> = { NEW: 'الجديد', DEFERRED_DUE: 'المؤجّل', NO_ANSWER_DUE: 'لا رد' };
const nounOf = (b: BucketKey): string => MOVE_NOUN[b] ?? b;
/** «لا رد ← المؤجّل ← الجديد». */
export const chainPathAr = (path: readonly BucketKey[]): string => path.map(nounOf).join(' ← ');
/** «لا رد ← المؤجّل ← الجديد: بتنعطى بمكان الجديد». */
export const chainAr = (path: readonly BucketKey[]): string => `${chainPathAr(path)}: بتنعطى بمكان ${nounOf(path[path.length - 1])}`;
/** The loop, said with its path: «النقل بيلف: لا رد ← الجديد ← لا رد». */
export const moveLoopAr = (loop: readonly BucketKey[]): string => `النقل بيلف: ${chainPathAr(loop)}`;
