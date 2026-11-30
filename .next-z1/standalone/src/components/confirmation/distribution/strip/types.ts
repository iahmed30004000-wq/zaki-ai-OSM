import type { PullBucket } from '@/lib/confirmation-center/settings-model';

/**
 * WHAT `GET /api/confirmation/distribution/agents` ANSWERS, AND WHAT THE STRIP DRAWS. Types only — safe for the client file and the server door both.
 *
 * `numbers` is null for a viewer without `team.monitor`: the server leaves the figures out, the strip then draws the card without them.
 */

export type AgentStatusKind = 'FORCED_NO_ANSWER' | 'FORCED_WINBACK' | 'ON_NEW' | 'BY_ORDER' | 'ALONE_NEW_FIRST' | 'OFF_DUTY';

/** Why the next pull comes from that bucket. */
export type NextPullReason = 'FORCED_HOUR' | 'PULL_ORDER' | 'ALONE' | 'EVERYBODY_FORCED' | 'NEW_INTERRUPTS' | 'TODAYS_ORDER';

export interface StripNumbers {
  /** In her hands plus held for her — what the hand limit counts. */
  inHand: number;
  handLimit: number;
  /** Orders she pulled today (store's day). */
  pulled: number;
  confirmed: number;
  /** confirmed ÷ pulled, 0…100, whole percent; null when she pulled nothing today. */
  ratePercent: number | null;
}

export interface StripAgent {
  id: string;
  name: string;
  onDuty: boolean;
  status: { kind: AgentStatusKind; /** «HH:MM», for the two forced kinds. */ until: string | null };
  /** Null when she is off duty, or the store is not dealing by the pull (manual). */
  next: { bucket: PullBucket | null; reason: NextPullReason } | null;
  phonePaired: boolean;
  numbers: StripNumbers | null;
}

export interface StripResponse {
  agents: StripAgent[];
  /** The viewer holds `team.monitor`: the cards carry numbers. */
  numbersShown: boolean;
  /** The store's day the numbers are of, YYYY-MM-DD. */
  day: string;
}
