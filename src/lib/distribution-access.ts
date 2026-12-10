/**
 * WHO MAY OPEN «التوزيع» — written once, for the three pages that lead to it (Part 6).
 *
 * `/confirmation/queue` and `/confirmation/follow-up` redirect INTO the distribution board; a supervisor who holds `confirmation.supervise` but neither `team.monitor` nor
 * `confirmation.reassign` cannot open that board, so for her the two old pages stay exactly what they were (no feature disappears behind a redirect to a refusal).
 * Pure: it takes the can-function the caller already has.
 */
export function mayOpenDistribution(can: (key: string) => boolean): boolean {
  return can('confirmation.supervise') && (can('team.monitor') || can('confirmation.reassign'));
}

/** The three views of the board. `stages` is the counters and the list; `deferred` and `winback` are the two lists of «المتابعة». */
export const DISTRIBUTION_VIEWS = ['stages', 'deferred', 'winback'] as const;
export type DistributionView = (typeof DISTRIBUTION_VIEWS)[number];

export const isDistributionView = (v: unknown): v is DistributionView => typeof v === 'string' && (DISTRIBUTION_VIEWS as readonly string[]).includes(v);

export const distributionHref = (view: DistributionView): string => `/confirmation/distribution?view=${view}`;
