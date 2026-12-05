import type { EngineDeskAgent } from '../desk';
import type { BucketKey } from '../registry';
import type { BaseState } from '../resolve';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE WORLD OF «جرّب على أمس» (RE5a1; pure types). Yesterday as the dry run sees it: the orders that were waiting, the girls' real shifts and the instants at which somebody REALLY pulled.
 *
 * NO CUSTOMER FIELD EXISTS HERE: an order is an opaque id, times, the source, the channel, the product, the offer, the region and its value in its own currency. A test reads this file to keep it so.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** The buckets yesterday's orders waited in — the shared ones the pull deals from. */
export const DRY_BUCKETS = ['NEW', 'DEFERRED_DUE', 'NO_ANSWER_DUE'] as const satisfies readonly BucketKey[];
export type DryBucket = (typeof DRY_BUCKETS)[number];

export interface DryOrder {
  /** Opaque: the order's id is a random token, it names no customer. */
  id: string;
  /** When it became pullable in its bucket (creation for «الجديد»; the promised / follow-up time for the others), ms. */
  arrivalMs: number;
  /** The time it was promised or is to be followed up (`postponedUntil ?? nextFollowUpAt`), ms; null = none. The rules read «minutes until the promised time» from it. */
  promisedAtMs: number | null;
  /** When the order was created, ms (the ordering stack reads it). */
  createdAtMs: number;
  bucket: DryBucket;
  confirmationStatus: string;
  source: string | null;
  channelKind: string | null;
  productId: string | null;
  offerId: string | null;
  regionId: string | null;
  attempts: number;
  /** In its own currency, never converted. */
  value: number;
  currency: string;
}

/** An instant at which somebody really pressed «اسحب» yesterday. Only WHEN and WHO: what she was dealt is what the dry run recomputes. */
export interface DryPull {
  atMs: number;
  agentId: string;
}

export interface DryWorld {
  /** `YYYY-MM-DD`, the store-local day replayed. */
  day: string;
  timezone: string;
  dayStartMs: number;
  dayEndMs: number;
  agents: readonly EngineDeskAgent[];
  orders: readonly DryOrder[];
  pulls: readonly DryPull[];
  /** Today's base rules for this girl at this minute of the day (forced hours move with the minute). */
  baseAt: (agentId: string, minute: number) => BaseState;
  /** The reader reads at most this many rows of each kind; `true` = more existed and were left out. */
  truncated: { orders: boolean; pulls: boolean };
  /** The owner's one fresh age (`fresh-order.ts`) as it stood when the day was read; absent = the default. */
  freshMinutes?: number;
}
