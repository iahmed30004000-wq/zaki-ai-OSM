import { describe, expect, it } from 'vitest';
import { NOTHING_TO_COUNT_AR, NO_BASELINE_AR, PENDING_DELIVERY_AR, SMALL_BASELINE_AR, SMALL_SAMPLE, SMALL_SAMPLE_AR, ruleMetrics, sampleOf } from './metrics';
import type { Figure, PulledOrder } from './types';

/**
 * «أداء القاعدة» — the numbers, on seeded cohorts whose answers are worked out by hand below.
 *
 * COHORT (40 orders): girls A (orders 0–19, hour 9) and B (20–39, hour 10), one day.
 *   reached 0–29 = 30 → 75% · confirmed 0–19 = 20 → 50% · of those 20: 10 delivered, 4 failed, 6 on the way → delivered 10/20 = 50%, 6 pending
 *   first call: orders 0–29 at 1…30 minutes → median (15+16)/2 = 15.5 · working hours: (A,9) and (B,10) = 2 → 40/2 = 20 an hour
 * BASELINE (50 orders): A hour 9 (0–24) and B hour 10 (25–49): reached 25 → 50% · confirmed 10 → 20% · of those 10: 5 delivered → 50%
 *   first call: 25 orders, all at 20 minutes → median 20 · working hours 2 → 50/2 = 25 an hour
 */
const order = (i: number, over: Partial<PulledOrder> = {}): PulledOrder => ({
  orderId: `o${i}`, agentId: 'A', pulledAtMs: 1_000 + i, hour: 9, weekday: 2, dayKey: '2026-12-01', bucket: 'NEW', source: 'WEB', productId: 'p1',
  reached: false, confirmed: false, delivery: 'NONE', firstCallMinutes: null, ...over,
});

const cohort = (): PulledOrder[] =>
  Array.from({ length: 40 }, (_, i) =>
    order(i, {
      agentId: i < 20 ? 'A' : 'B', hour: i < 20 ? 9 : 10, reached: i < 30, confirmed: i < 20, firstCallMinutes: i < 30 ? i + 1 : null,
      delivery: i < 10 ? 'DELIVERED' : i < 14 ? 'FAILED' : i < 20 ? 'ON_THE_WAY' : 'NONE', source: i % 4 === 0 ? 'FB' : 'WEB',
    })
  );
const baseline = (): PulledOrder[] =>
  Array.from({ length: 50 }, (_, i) =>
    order(100 + i, { agentId: i < 25 ? 'A' : 'B', hour: i < 25 ? 9 : 10, reached: i < 25, confirmed: i < 10, delivery: i < 5 ? 'DELIVERED' : i < 10 ? 'FAILED' : 'NONE', firstCallMinutes: i < 25 ? 20 : null })
  );

const fig = (m: ReturnType<typeof ruleMetrics>, key: Figure['key']): Figure => m.figures.find((f) => f.key === key) as Figure;

describe('ruleMetrics — hand-computed cohorts', () => {
  const m = ruleMetrics(cohort(), baseline());

  it('the six figures with their numbers, baselines and ↑/↓', () => {
    expect(fig(m, 'pulled')).toMatchObject({ value: 40, direction: null, baseline: null, verdictAr: null });
    expect(fig(m, 'reached')).toMatchObject({ value: 75, numerator: 30, denominator: 40, baseline: 50, diff: 25, direction: 'UP', better: true });
    expect(fig(m, 'confirmed')).toMatchObject({ value: 50, numerator: 20, denominator: 40, baseline: 20, diff: 30, direction: 'UP', better: true });
    expect(fig(m, 'delivered')).toMatchObject({ value: 50, numerator: 10, denominator: 20, baseline: 50, diff: 0, direction: 'SAME', better: null, pending: 6 });
    expect(fig(m, 'firstCall')).toMatchObject({ value: 15.5, numerator: 30, denominator: 40, baseline: 20, diff: -4.5, direction: 'DOWN', better: true });
    expect(fig(m, 'perHour')).toMatchObject({ value: 20, numerator: 40, denominator: 2, baseline: 25, diff: -5, direction: 'DOWN', better: false });
  });

  it('EVERY figure carries its «قاعدة الاحتساب» in words, with its own numbers', () => {
    for (const f of m.figures) expect(f.ruleAr.length).toBeGreaterThan(20);
    expect(fig(m, 'reached').ruleAr).toContain('(30 من 40)');
    expect(fig(m, 'delivered').ruleAr).toContain('المؤكدة بس (10 من 20)');
    expect(fig(m, 'perHour').ruleAr).toContain('(40 من 2)');
  });

  it('a delivered % that is not final says so and never guesses', () => {
    expect(fig(m, 'delivered').noteAr).toBe(PENDING_DELIVERY_AR);
    expect(fig(m, 'confirmed').noteAr).toBeNull();
  });

  it('the breakdowns: by girl, hour, weekday, source and product, most orders first, ties by key', () => {
    expect(m.breakdowns.agent.map((r) => [r.key, r.pulled])).toEqual([['A', 20], ['B', 20]]);
    expect(m.breakdowns.agent[0]).toMatchObject({ reachedPct: 100, confirmedPct: 100, deliveredPct: 50, sample: 'SMALL', verdictAr: SMALL_SAMPLE_AR });
    expect(m.breakdowns.agent[1]).toMatchObject({ reachedPct: 50, confirmedPct: 0, deliveredPct: null });
    expect(m.breakdowns.hour.map((r) => r.labelAr)).toEqual(['09:00', '10:00']);
    expect(m.breakdowns.weekday).toEqual([expect.objectContaining({ key: '2', labelAr: 'الثلاثاء', pulled: 40, sample: 'OK', verdictAr: null })]);
    expect(m.breakdowns.source.map((r) => [r.key, r.pulled])).toEqual([['WEB', 30], ['FB', 10]]);
    expect(m.breakdowns.product.map((r) => [r.key, r.pulled])).toEqual([['p1', 40]]);
  });

  it('is deterministic: the same orders in any order give the same answer', () => {
    expect(ruleMetrics([...cohort()].reverse(), [...baseline()].reverse())).toEqual(m);
  });
});

describe('ruleMetrics — the honest edges', () => {
  it(`under ${SMALL_SAMPLE} orders the verdict is «${SMALL_SAMPLE_AR}»: the value stays, the arrow goes`, () => {
    const small = ruleMetrics(cohort().slice(0, 10), baseline());
    expect(small.sample).toBe('SMALL');
    expect(small.sampleAr).toBe(SMALL_SAMPLE_AR);
    for (const f of small.figures.filter((x) => x.key !== 'pulled')) expect(f).toMatchObject({ verdictAr: SMALL_SAMPLE_AR, diff: null, direction: null, better: null });
    expect(fig(small, 'reached').value).toBe(100);
    expect(sampleOf(29)).toBe('SMALL');
    expect(sampleOf(30)).toBe('OK');
    expect(sampleOf(0)).toBe('NONE');
  });

  it('baseline equal to the cohort ⇒ every difference is exactly zero and SAME', () => {
    const same = ruleMetrics(cohort(), cohort());
    for (const f of same.figures.filter((x) => x.key !== 'pulled')) expect(f).toMatchObject({ diff: 0, direction: 'SAME', better: null, verdictAr: null });
  });

  it('no baseline at all, or a small one, says so instead of comparing', () => {
    expect(fig(ruleMetrics(cohort(), []), 'confirmed')).toMatchObject({ verdictAr: NO_BASELINE_AR, diff: null, direction: null });
    expect(fig(ruleMetrics(cohort(), baseline().slice(0, 5)), 'confirmed')).toMatchObject({ verdictAr: SMALL_BASELINE_AR, diff: null });
  });

  it('zero denominators are null, never 0: nothing pulled; nothing confirmed; no call yet', () => {
    const none = ruleMetrics([], []);
    expect(none.sample).toBe('NONE');
    for (const f of none.figures.filter((x) => ['reached', 'confirmed', 'delivered', 'firstCall', 'perHour'].includes(x.key))) expect(f.value).toBeNull();
    expect(none.breakdowns.agent).toEqual([]);

    const unconfirmed = Array.from({ length: 31 }, (_, i) => order(i));
    const m = ruleMetrics(unconfirmed, baseline());
    expect(fig(m, 'delivered')).toMatchObject({ value: null, denominator: 0, noteAr: NOTHING_TO_COUNT_AR });
    expect(fig(m, 'confirmed').value).toBe(0);
    expect(fig(m, 'firstCall')).toMatchObject({ value: null, noteAr: 'ما في مكالمات بعد السحب' });
  });
});
