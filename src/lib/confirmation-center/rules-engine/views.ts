import type { Rule, Selection } from './model';
import { bucketByKey, type BucketKey } from './registry';
import { exhaustedSentence } from './quota-words';
import { chainAr, movesOf } from './move-chains';
import { spentPeriods, type AgentContext, type Resolved } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «افحص موظفة (بالمحرك)» (RE3f; pure): the check is GIVEN the resolver's answer for the one moment (`resolveFor` of the pull) and only puts it in words — it holds NO logic of the engine.
 * (The day table's builder is `simple/views/day-table.ts`; it reads the pro editor's day grid, which asks `resolve()` once per segment per seat.)
 *
 * Nothing here reads a clock, a database or a person: ids, minutes, bucket keys, rule names and numbers. The name of the girl arrives from the door, and only when the viewer
 * may read it. No customer field exists in any shape below (a test reads this file to keep it so).
 * ═══════════════════════════════════════════════════════════════════════
 */

export interface WonBy {
  ruleId: string;
  nameAr: string;
  oneOff: boolean;
}

// ───────────────────────── «افحص موظفة» ─────────────────────────

/** One bucket of her answer now, in the order she is asked. */
export interface CheckBucket {
  bucket: BucketKey;
  labelAr: string;
  /** What is left of her quota in it; `null` = no limit. */
  quotaLeft: number | null;
  /** The quota of it is used up — she is passed over. */
  spent: boolean;
  /** The order filter of the rules on it (conditions about the order only), for the screen to say in words. */
  filter: Selection | null;
  /** How many orders wait in it (the shared buckets); `null` = not counted here (the win-back pool). */
  waiting: number | null;
}

export interface CheckAnswer {
  agentId: string;
  turn: number;
  nameAr: string | null;
  /** The instant asked, ISO. */
  at: string;
  /** What stops her right now — each one an Arabic sentence; empty = nothing stops her. */
  stops: string[];
  /** The engine deals to her (a rule reaches her and nothing above switched it off). */
  engineDeals: boolean;
  /** The buckets in the order she is asked; empty when the engine does not deal to her. */
  buckets: CheckBucket[];
  /** The bucket she would pull from now (first with quota left and an order waiting); `null` = none. */
  pullFrom: BucketKey | null;
  decidedBy: WonBy[];
  /** Forced / one-off / plan notes. */
  notes: string[];
  /** «لا رد ← المؤجّل ← الجديد: بتنعطى بمكان الجديد» — the move chains that reach her now (RE5b-3), from the one function the pull reads. */
  moves: string[];
  whyAr: string[];
  /** The whole answer in one sentence. */
  sentenceAr: string;
}

export interface CheckInput {
  agentId: string;
  turn: number;
  nameAr: string | null;
  at: Date;
  /** The sentences that stop her before the resolver is even asked: the flow, the engine, the mode, her shift. */
  stops: readonly string[];
  /** The resolver's answer for her now, with her context; `null` when the engine does not deal to her. */
  resolved: Resolved | null;
  context: AgentContext | null;
  rules: readonly Rule[];
  /** How many orders wait per shared bucket, on the pull's own predicates. */
  waiting: Partial<Record<BucketKey, number>>;
  /** The saved no-answer plan runs: it stays the authority on what is due. */
  planned: boolean;
}

export const NOT_REACHED_AR = 'ما في قاعدة محرك عليها هلق — بتسحب بالأساس.';

export function buildCheck(input: CheckInput): CheckAnswer {
  const { resolved, context } = input;
  const rules = new Map(input.rules.map((r) => [r.id, r]));
  const stops = [...input.stops];
  const buckets: CheckBucket[] = resolved
    ? resolved.buckets.map((bucket) => ({
        bucket,
        labelAr: bucketByKey(bucket)?.labelAr ?? bucket,
        quotaLeft: resolved.quotaLeft[bucket] ?? null,
        spent: resolved.quotaLeft[bucket] === 0,
        filter: resolved.filters[bucket] ?? null,
        waiting: input.waiting[bucket] ?? null,
      }))
    : [];
  const spent = buckets.filter((b) => b.spent);
  if (resolved && spent.length === buckets.length && buckets.length > 0 && context) stops.push(exhaustedSentence(spent.map((b) => spentPeriods(resolved.caps[b.bucket], b.bucket, context))));
  // The first bucket the pull would really deal from: quota left, and an order waiting (a bucket nobody counted is not promised).
  const first = stops.length > 0 ? undefined : buckets.find((b) => !b.spent && b.waiting !== null && b.waiting > 0);
  const decidedBy: WonBy[] = (resolved?.why ?? []).filter((w) => w.code === 'APPLIED').map((w) => ({ ruleId: w.ruleId, nameAr: rules.get(w.ruleId)?.nameAr ?? '', oneOff: rules.get(w.ruleId)?.oneOff === true }));
  const notes: string[] = [];
  if (resolved === null && stops.length === 0) notes.push(NOT_REACHED_AR);
  for (const w of decidedBy) if (w.oneOff) notes.push(`«${w.nameAr}» قاعدة عابرة شغّالة هلق.`);
  if (input.planned && resolved) notes.push('خطة لا رد المحفوظة هي اللي بتحدد المستحق ودور مين، والقواعد بتفلتر وبترتّب فوقها.');
  const sentenceAr = stops.length > 0 ? stops[0] : first ? `لو ضغطت «اسحب» هلق بتسحب من «${first.labelAr}».` : resolved ? 'لو ضغطت «اسحب» هلق ما في طلب مناسب بالسلال اللي عليها.' : NOT_REACHED_AR;
  return {
    agentId: input.agentId,
    turn: input.turn,
    nameAr: input.nameAr,
    at: input.at.toISOString(),
    stops,
    engineDeals: resolved !== null,
    buckets,
    pullFrom: first?.bucket ?? null,
    decidedBy,
    notes,
    moves: resolved ? movesOf(resolved.effects, resolved.buckets).chains.map((c) => chainAr(c.path)) : [],
    whyAr: (resolved?.why ?? []).map((w) => w.textAr),
    sentenceAr,
  };
}
