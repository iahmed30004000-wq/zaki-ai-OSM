import { forcedSlots, type CenterAgent, type RotationKey } from './conflicts';
import { PULL_BUCKETS, type CenterSettings, type PullBucket } from './settings-model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PULL DECISION OF A STORE (the centre's stage 2; the prompt's section 2.6). Pure: no database, no clock. The pull asks it through `center-pull.ts`.
 *
 * It answers ONE question: for this puller at this minute, in which order are the buckets asked? Whether a bucket has an order for her is the engine's question —
 * it takes the first bucket that answers, so «ساعتها الإجبارية، إذا فيها طلبات إلها» is that bucket asked first, with the rest of the order behind it.
 *
 * A store that saved neither a pull order nor a forced hour gets null: the engine's own order, untouched.
 *
 * «لازم وحدة ع الأقل تضل على الجديد»: the save is judged on the whole desk (`conflicts.ts`), and fewer may check in than the desk holds. The rotation is counted
 * among those on duty, and when that leaves EVERY one of them forced, «الجديد» goes first for each — the rule of the one agent alone, applied to all of them.
 * ═══════════════════════════════════════════════════════════════════════
 */

type ForcedBucket = Extract<PullBucket, 'NO_ANSWER_DUE' | 'WINBACK'>;

const ROTATION_OF: Record<ForcedBucket, RotationKey> = { NO_ANSWER_DUE: 'noAnswer', WINBACK: 'winback' };

export interface PullChoice {
  bucket: PullBucket;
  /** Her forced hour put it where it is, or the store's order did. */
  reason: 'FORCED_HOUR' | 'PULL_ORDER';
}

/** Why «الجديد» is ahead of the hour she is in. */
export type NewAheadOfHerHour = 'ALONE' | 'EVERYBODY_FORCED' | 'NEW_INTERRUPTS';

export interface PullDecision {
  choices: PullChoice[];
  /** The forced hours she is inside at this minute, in minutes of the store's day. */
  forced: { bucket: ForcedBucket; from: number; to: number }[];
  /** Null = she is in no forced hour, or a forced bucket is ahead of «الجديد». */
  newAhead: NewAheadOfHerHour | null;
}

export interface PullAsk {
  /** Whoever is on duty now, in turn order (`seatAgents`). The rotations are counted among them. */
  onDuty: readonly CenterAgent[];
  /** The one pulling. When she is not among `onDuty` she has no turn in any rotation. */
  puller: CenterAgent;
  /** The minute of the store's day. */
  minute: number;
}

export function decidePull(settings: Pick<CenterSettings, 'pullOrder' | 'forced'>, ask: PullAsk): PullDecision | null {
  const { forced } = settings;
  if (settings.pullOrder === null && forced.noAnswer === null && forced.winback === null) return null;

  // With forced hours and no saved order: the order of the buckets as the prompt lists it, «الجديد» first.
  const order: readonly PullBucket[] = settings.pullOrder ?? PULL_BUCKETS;
  const running = (Object.keys(ROTATION_OF) as ForcedBucket[]).flatMap((bucket) => {
    const key = ROTATION_OF[bucket];
    const rotation = forced[key];
    return forcedSlots(rotation, ask.onDuty, key)
      .filter((slot) => slot.from <= ask.minute && ask.minute < slot.to)
      .map((slot) => ({ bucket, agentId: slot.agentId, from: slot.from, to: slot.to, newInterrupts: rotation!.newInterrupts }));
  });

  const mine = running.filter((slot) => slot.agentId === ask.puller.id).sort((a, b) => order.indexOf(a.bucket) - order.indexOf(b.bucket));
  const hers = mine.map((slot) => slot.bucket as PullBucket);
  const rest = order.filter((b) => b !== 'NEW' && !hers.includes(b) && (b !== 'WINBACK' || ask.puller.takesWinback));

  const everybody = mine.length > 0 && ask.onDuty.every((a) => running.some((slot) => slot.agentId === a.id));
  const nobodyElseForNew: NewAheadOfHerHour | null = !everybody ? null : ask.onDuty.length === 1 ? 'ALONE' : 'EVERYBODY_FORCED';
  // An hour «الجديد بيقطعها» comes right after it; one it does not interrupt comes before it.
  const before = nobodyElseForNew ? [] : mine.filter((slot) => !slot.newInterrupts).map((slot) => slot.bucket as PullBucket);
  const after = hers.filter((b) => !before.includes(b));

  const choice = (bucket: PullBucket): PullChoice => ({ bucket, reason: hers.includes(bucket) ? 'FORCED_HOUR' : 'PULL_ORDER' });
  return {
    choices: [...before, 'NEW' as const, ...after, ...rest].map(choice),
    forced: mine.map(({ bucket, from, to }) => ({ bucket, from, to })),
    newAhead: mine.length === 0 || before.length > 0 ? null : (nobodyElseForNew ?? 'NEW_INTERRUPTS'),
  };
}
