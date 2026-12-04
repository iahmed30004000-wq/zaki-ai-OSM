import type { EngineDocument } from '../model';
import { simulateDay, type DayRun } from './simulate';
import { DRY_BUCKETS, type DryBucket, type DryWorld } from './world';
import { SMALL_SAMPLE_ORDERS, type Headline } from './words';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * `dryRun(world, docA, docB)` (RE5a1; pure): yesterday replayed under (A) the document in force and (B) the document as edited — the same orders, the same shifts, the same pull instants; only
 * the rules differ. Every simulated pull is `pickOne` (`simulate.ts`), i.e. THE resolver and THE comparator. Deterministic: nothing here reads a clock or draws a number.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** Orders waiting longer than this are counted as «waited» (minutes). */
export const WAIT_THRESHOLD_MIN = 30;

export interface DryRunResult {
  day: string;
  thresholdMin: number;
  orders: number;
  pulls: number;
  a: DayRun;
  b: DayRun;
  /** Something differs between the two (a pull, a wait, a gap). */
  differs: boolean;
  headlines: Headline[];
  smallSample: boolean;
  truncated: DryWorld['truncated'];
}

const sameBuckets = (x: Record<DryBucket, number>, y: Record<DryBucket, number>): boolean => DRY_BUCKETS.every((k) => x[k] === y[k]);

export function dryRun(world: DryWorld, docA: EngineDocument, docB: EngineDocument, thresholdMin: number = WAIT_THRESHOLD_MIN, shouldStop?: () => boolean): DryRunResult {
  const a = simulateDay(world, docA, thresholdMin, shouldStop);
  const b = simulateDay(world, docB, thresholdMin, shouldStop);

  const headlines: Headline[] = [];
  // The girl and the bucket where the change is biggest.
  let best: Headline | null = null;
  for (const agent of world.agents) {
    for (const bucket of DRY_BUCKETS) {
      const x = a.byAgent[agent.id]?.[bucket] ?? 0;
      const y = b.byAgent[agent.id]?.[bucket] ?? 0;
      if (x === y) continue;
      if (!best || Math.abs(y - x) > Math.abs(best.b - best.a)) best = { kind: 'AGENT_BUCKET', agentId: agent.id, bucket, a: x, b: y };
    }
  }
  if (best) headlines.push(best);
  if (a.wait.medianMin !== null && b.wait.medianMin !== null && a.wait.medianMin !== b.wait.medianMin) headlines.push({ kind: 'MEDIAN_WAIT', a: a.wait.medianMin, b: b.wait.medianMin });
  const gap = DRY_BUCKETS.filter((k) => a.uncoveredHours[k] !== b.uncoveredHours[k]).sort((x, y) => Math.abs(b.uncoveredHours[y] - a.uncoveredHours[y]) - Math.abs(b.uncoveredHours[x] - a.uncoveredHours[x]) || DRY_BUCKETS.indexOf(x) - DRY_BUCKETS.indexOf(y))[0];
  if (gap) headlines.push({ kind: 'COVERAGE', bucket: gap, a: a.uncoveredHours[gap], b: b.uncoveredHours[gap] });

  const differs =
    !sameBuckets(a.pulled, b.pulled) || !sameBuckets(a.dry, b.dry) || !sameBuckets(a.uncoveredHours, b.uncoveredHours) || a.wait.medianMin !== b.wait.medianMin || a.wait.p90Min !== b.wait.p90Min || a.wait.over !== b.wait.over ||
    a.hours.some((h, i) => JSON.stringify(h.byAgent) !== JSON.stringify(b.hours[i].byAgent));
  return { day: world.day, thresholdMin, orders: world.orders.length, pulls: world.pulls.length, a, b, differs, headlines, smallSample: world.orders.length < SMALL_SAMPLE_ORDERS, truncated: world.truncated };
}
