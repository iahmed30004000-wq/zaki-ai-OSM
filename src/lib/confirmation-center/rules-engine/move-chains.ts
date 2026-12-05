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
  for (const from of [...next.keys()].filter(ok).sort(byFlow)) {
    const path: BucketKey[] = [from];
    let at = from;
    let looped = false;
    while (next.has(at)) {
      const to = next.get(at) as BucketKey;
      if (path.includes(to)) {
        looped = true;
        break;
      }
      if (!ok(to)) break;
      path.push(to);
      at = to;
    }
    // A basket that leads into a loop moves nowhere: a loop is no chain.
    if (looped || path.length < 2) continue;
    finalOf[from] = at;
    chains.push({ path, from, final: at });
  }
  return { finalOf, chains, cycle: loopOf(edges) };
}

const byFlow = (a: BucketKey, b: BucketKey): number => (SHARED as readonly string[]).indexOf(b) - (SHARED as readonly string[]).indexOf(a);

/** A loop among ALL the hops said (not only the strongest per `from`): the door refuses a document that holds one, whoever it would reach. Null when none. */
export function loopOf(edges: readonly { from: BucketKey; to: BucketKey }[]): BucketKey[] | null {
  const out = new Map<BucketKey, Set<BucketKey>>();
  for (const e of edges) if (e.from !== e.to && isShared(e.from) && isShared(e.to)) out.set(e.from, (out.get(e.from) ?? new Set()).add(e.to));
  const walk = (at: BucketKey, path: BucketKey[]): BucketKey[] | null => {
    for (const to of [...(out.get(at) ?? [])].sort(byFlow)) {
      if (path.includes(to)) return [...path.slice(path.indexOf(to)), to];
      const found = walk(to, [...path, to]);
      if (found) return found;
    }
    return null;
  };
  for (const start of [...out.keys()].sort(byFlow)) {
    const found = walk(start, [start]);
    if (found) return found;
  }
  return null;
}

/** The hops the MOVE effects say, weakest first (effects arrive weakest first). */
export const moveEdges = (effects: readonly Effect[]): { from: BucketKey; to: BucketKey }[] =>
  effects.filter((e) => e.action.action === 'MOVE').map((e) => ({ from: String(e.action.from) as BucketKey, to: String(e.action.to) as BucketKey }));

/** What moves for HER now (the new orders never move out of their own basket — someone must always stay on them; the checker blocks such a rule and the pull ignores one): every `from` that reaches a final basket through baskets she is already dealt (`buckets`). Nothing is written to any order. */
export const movesOf = (effects: readonly Effect[], buckets: readonly BucketKey[]): MoveChains => moveChains(moveEdges(effects).filter((e) => e.from !== 'NEW'), buckets);


/** The short noun of a basket inside a chain sentence. */
export const MOVE_NOUN: Partial<Record<BucketKey, string>> = { NEW: 'الجديد', DEFERRED_DUE: 'المؤجّل', NO_ANSWER_DUE: 'لا رد' };
const nounOf = (b: BucketKey): string => MOVE_NOUN[b] ?? b;
/** «لا رد ← المؤجّل ← الجديد». */
export const chainPathAr = (path: readonly BucketKey[]): string => path.map(nounOf).join(' ← ');
/** «لا رد ← المؤجّل ← الجديد: بتنعطى بمكان الجديد». */
export const chainAr = (path: readonly BucketKey[]): string => `${chainPathAr(path)}: بتنعطى بمكان ${nounOf(path[path.length - 1])}`;
/** The loop, said with its path: «النقل بيلف: لا رد ← الجديد ← لا رد». */
export const moveLoopAr = (loop: readonly BucketKey[]): string => `النقل بيلف: ${chainPathAr(loop)}`;

/**
 * The chains a whole document says, for the screens that show a rule (card, builder sentence, pro panel, brief): the same `moveChains`, over every MOVE action of every rule.
 * Sorted so the same document always reads the same; a screen shows what the rules SAY — which one wins for a given girl is the resolver's answer, read by the pull and the check.
 */
type RuleLike = { id: string; then: readonly { action: string; [k: string]: unknown }[] };
export const documentMoveEdges = (rules: readonly RuleLike[]): { from: BucketKey; to: BucketKey }[] =>
  rules
    .flatMap((r) => r.then.filter((a) => a.action === 'MOVE').map((a) => ({ id: r.id, from: String(a.from) as BucketKey, to: String(a.to) as BucketKey })))
    .sort((x, y) => (x.id < y.id ? 1 : x.id > y.id ? -1 : 0));
export const documentMoves = (rules: readonly RuleLike[]): MoveChains => moveChains(documentMoveEdges(rules));

/** The sentence a rule's MOVE says: the whole chain when it is one, the single hop otherwise. */
export function moveSentenceAr(from: BucketKey, to: BucketKey, chains?: MoveChains): string {
  const chain = chains?.chains.find((c) => c.from === from);
  return chain ? chainAr(chain.path) : `${nounOf(from)} ← ${nounOf(to)}: بتنعطى بمكان ${nounOf(to)}`;
}

/**
 * Which moves are really carried out for her now: a basket that is HER FORCED HOUR (her no-answer hour) is dealt on its own, first, and is not moved; one whose own quota is spent
 * or that is held for her is not dealt through the final slot either — the real basket's hour, quota and hold stay the ones that count.
 */
export function openMoves(finalOf: Partial<Record<BucketKey, BucketKey>>, state: { forced: ReadonlySet<string>; quotaLeft: Partial<Record<BucketKey, number | null>>; held: ReadonlySet<BucketKey> }): Partial<Record<BucketKey, BucketKey>> {
  return Object.fromEntries(Object.entries(finalOf).filter(([b]) => !state.forced.has(b) && state.quotaLeft[b as BucketKey] !== 0 && !state.held.has(b as BucketKey))) as Partial<Record<BucketKey, BucketKey>>;
}
