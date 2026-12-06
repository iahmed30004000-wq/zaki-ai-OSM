import type { Effect } from './resolve';
import type { BucketKey, FeedLane } from './registry';

/**
 * THE BREAKER (P3) — pure. A win-back basket is fed by three sources: her own list, what came back, the bank. A rule (FEED) says which of them feed her NOW and in which order;
 * a stronger rule with a condition on her list («agent.list.open», «agent.list.ageMinutes»…) is the breaker that flips her from the list to the bank. No rule that speaks of a basket
 * = all three in the order the pull has always dealt them. The strongest layer has the last word, per basket (the resolver hands the effects weakest first).
 */
export function activeFeeds(effects: readonly Effect[]): Partial<Record<BucketKey, readonly FeedLane[]>> {
  const out: Partial<Record<BucketKey, readonly FeedLane[]>> = {};
  for (const e of effects) {
    if (e.action.action !== 'FEED') continue;
    const lanes = (e.action.lanes as FeedLane[]).filter((l, i, all) => all.indexOf(l) === i);
    out[e.action.bucket as BucketKey] = lanes;
  }
  return out;
}
