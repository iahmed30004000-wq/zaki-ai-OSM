import { BUCKET_KEYS, type BucketKey } from './registry';
import type { Counters } from './resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WHAT A GIRL PULLED, READ FROM THE HISTORY LINES THE PULLS ALREADY WRITE (extracted from `pull.ts` for MAT-2 so the puller and her colleagues are counted by the SAME
 * function — no second copy). Pure: lines in, counts out. No customer, no order: a line is a time and the bucket its `why` names.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** The bucket a history line's `why` belongs to; a held, priority or unknown line belongs to none. */
export const BUCKET_OF_STEP: Partial<Record<string, BucketKey>> = { NEW: 'NEW', PROMISE: 'DEFERRED_DUE', POSTPONED_DUE: 'DEFERRED_DUE', RETRY_DUE: 'NO_ANSWER_DUE', RETRY_EARLY: 'NO_ANSWER_EARLY', OLDEST: 'NO_ANSWER_DUE', WINBACK_NEW: 'WINBACK_NEW', WINBACK_OLD: 'WINBACK_OLD', WINBACK_RETURN: 'RETURNS' };

export const bucketOfLine = (metadata: string | null): BucketKey | null => {
  try {
    const parsed: unknown = metadata ? JSON.parse(metadata) : null;
    const why = parsed && typeof parsed === 'object' ? (parsed as { why?: unknown }).why : null;
    return typeof why === 'string' ? (BUCKET_OF_STEP[why] ?? null) : null;
  } catch {
    return null;
  }
};

export const HOUR_MS = 3_600_000;

export interface PullLineRow {
  createdAt: Date;
  metadata: string | null;
}

export interface Tally {
  counters: Record<BucketKey, Counters>;
  pulled: number;
  lastPullMs: Partial<Record<BucketKey, number>>;
}

/** Today's lines of ONE girl, oldest first: her counters per bucket (today / this hour / since `runFrom`), what she pulled in all, her last pull per bucket, and — per bucket — how many she pulled since her last pull from it (M4). */
export function tally(lines: readonly PullLineRow[], nowMs: number, runFromMs: number): Tally {
  const fresh = (): Counters & { pullsAtMs: number[] } => ({ doneToday: 0, doneThisHour: 0, doneThisRun: 0, inHand: 0, pulledSince: 0, pullsAtMs: [] });
  const counters = Object.fromEntries(BUCKET_KEYS.map((b) => [b, fresh()])) as unknown as Record<BucketKey, Counters & { pullsAtMs: number[] }>;
  const lastPullMs: Partial<Record<BucketKey, number>> = {};
  let pulled = 0;
  for (const line of [...lines].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const bucket = bucketOfLine(line.metadata);
    if (!bucket) continue;
    pulled++;
    const at = line.createdAt.getTime();
    lastPullMs[bucket] = Math.max(lastPullMs[bucket] ?? 0, at);
    counters[bucket].doneToday++;
    if (at > nowMs - HOUR_MS) counters[bucket].doneThisHour++;
    if (at >= runFromMs) counters[bucket].doneThisRun++;
    counters[bucket].pullsAtMs.push(at);
    for (const other of BUCKET_KEYS) counters[other].pulledSince = other === bucket ? 0 : (counters[other].pulledSince ?? 0) + 1;
  }
  return { counters, pulled, lastPullMs };
}
