import { forcedSlots, type CenterAgent, type RotationKey } from '../conflicts';
import { PULL_BUCKETS, type CenterSettings, type PullBucket } from '../settings-model';
import type { Quota } from './model';
import type { BucketKey } from './registry';
import type { BaseState, BucketCaps } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * TODAY'S STORE SETTINGS AS THE RESOLVER'S BASE STATE (RE1d; lib only — the Phase 2 pull adapter reads it, and the golden gate holds it equal to `decidePull`).
 *
 * The pull today knows four buckets; the engine seven. «الاسترجاع» of today is BOTH winback buckets, the newer first (PLAN D7), and the buckets today does not pull
 * (المرتجع، المشاكل) are not in the base: a rule may add them. The order is written here from the settings' own words and `forcedSlots` — NOT by calling
 * `decidePull`, so the golden compares two readings of the same settings:
 *
 *   · no saved order and no forced hour → the engine's own order, untouched (every bucket, nobody filtered);
 *   · otherwise: «الجديد» first of the saved order, a forced hour she is inside goes BEFORE it unless it is «الجديد بيقطعها», or when every girl on duty is inside a
 *     forced hour (then «الجديد» is first for each of them), and the winback of a girl who does not take it is left out;
 *   · her numbers: the base hand limit is the in-hand cap of every bucket.
 *
 * The no-answer PLAN (when the next attempt comes) does not order buckets, so it is not here: it stays the plan's own.
 * ═══════════════════════════════════════════════════════════════════════
 */

const ENGINE_OF: Record<PullBucket, readonly BucketKey[]> = { NEW: ['NEW'], DEFERRED_DUE: ['DEFERRED_DUE'], NO_ANSWER_DUE: ['NO_ANSWER_DUE'], WINBACK: ['WINBACK_NEW', 'WINBACK_OLD'], NO_ANSWER_EARLY: ['NO_ANSWER_EARLY'] };

/** Today's buckets in the engine's words. */
export const engineBucketsOf = (buckets: readonly PullBucket[]): BucketKey[] => buckets.flatMap((b) => [...ENGINE_OF[b]]);

const ROTATIONS: readonly (readonly [Extract<PullBucket, 'NO_ANSWER_DUE' | 'WINBACK'>, RotationKey])[] = [
  ['NO_ANSWER_DUE', 'noAnswer'],
  ['WINBACK', 'winback'],
];

export interface PullPlace {
  /** The one pulling — her `takesWinback` and special hours count. */
  puller: CenterAgent;
  /** The minute of the store's day. */
  minute: number;
}

/** The buckets she is asked, in order, at this minute — today's decision, in today's four buckets. */
export function todayOrder(settings: Pick<CenterSettings, 'pullOrder' | 'forced'>, seats: readonly CenterAgent[], at: PullPlace): PullBucket[] {
  const { pullOrder, forced } = settings;
  if (pullOrder === null && forced.noAnswer === null && forced.winback === null) return [...PULL_BUCKETS];
  const order: readonly PullBucket[] = pullOrder ?? PULL_BUCKETS;
  const slots = ROTATIONS.flatMap(([bucket, key]) =>
    forcedSlots(forced[key], seats, key).map((s) => ({ bucket, agentId: s.agentId, on: at.minute >= s.from && at.minute < s.to, interrupts: forced[key]!.newInterrupts }))
  ).filter((s) => s.on);
  const hers = slots.filter((s) => s.agentId === at.puller.id).sort((a, b) => order.indexOf(a.bucket) - order.indexOf(b.bucket));
  const everyoneForced = hers.length > 0 && seats.every((a) => slots.some((s) => s.agentId === a.id));
  const first = everyoneForced ? [] : hers.filter((s) => !s.interrupts).map((s) => s.bucket as PullBucket);
  const forcedHere = hers.map((s) => s.bucket as PullBucket);
  const rest = order.filter((b) => b !== 'NEW' && !forcedHere.includes(b) && (b !== 'WINBACK' || at.puller.takesWinback));
  return [...first, 'NEW', ...forcedHere.filter((b) => !first.includes(b)), ...rest];
}

/** Today's settings as the base state for one girl at one minute: the order of the buckets, and the hand limit of her numbers. No filters and no ordering pieces. */
export function baseStateOf(settings: CenterSettings, seats: readonly CenterAgent[], numbers: { hand: number } | null, at: PullPlace): BaseState {
  const buckets = engineBucketsOf(todayOrder(settings, seats, at));
  const caps: Partial<Record<BucketKey, BucketCaps>> = {};
  if (numbers) for (const b of buckets) caps[b] = { IN_HAND: numbers.hand as Quota };
  return { buckets, filters: {}, caps, stack: {} };
}
