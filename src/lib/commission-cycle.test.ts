import { describe, expect, it } from 'vitest';
import { cycleProblem, maturedCycles, ruleCoversCycle } from './commission-cycle';

/** The newest matured span, or null. */
const maturedCycle = (rule: Parameters<typeof maturedCycles>[0], tz: string, now: Date) => maturedCycles(rule, tz, now, 1)[0] ?? null;

/**
 * «كل N يوم» (ج٢): the spans are counted in the STORE's calendar from a known first day, and paid once they have matured.
 * Anchor: Saturday 2026-12-12, 14 days, 10 days' wait (the owner's numbers) — the first span is 12/12 → 26/12 and matures on 5/1/2027.
 */
const RULE = { periodDays: 14, periodAnchor: new Date('2026-12-12T00:00:00.000Z'), settleLagDays: 10 };
const TZ = 'Asia/Damascus';

describe('maturedCycle', () => {
  it('nothing is due while the first span has not matured', () => {
    expect(maturedCycle(RULE, TZ, new Date('2026-12-30T12:00:00Z'))).toBeNull();
    // The span ended on the 26th; the 10 days run out on 5/1 — the 4th is still inside the wait.
    expect(maturedCycle(RULE, TZ, new Date('2027-01-04T12:00:00Z'))).toBeNull();
  });

  it('the first span matures on the store day it ends + the wait', () => {
    const c = maturedCycle(RULE, TZ, new Date('2027-01-05T12:00:00Z'));
    expect(c?.index).toBe(0);
    // Damascus is UTC+3 all year: the store's midnight of the 12th is the 11th 21:00 UTC.
    expect(c?.start.toISOString()).toBe('2026-12-11T21:00:00.000Z');
    expect(c?.end.toISOString()).toBe('2026-12-25T21:00:00.000Z');
  });

  it('the next span follows right after, 14 days later, and one span is one start', () => {
    const a = maturedCycle(RULE, TZ, new Date('2027-01-05T12:00:00Z'))!;
    const b = maturedCycle(RULE, TZ, new Date('2027-01-19T12:00:00Z'))!;
    expect(b.index).toBe(1);
    expect(b.start.getTime()).toBe(a.end.getTime());
    // The same span however many times the job looks inside it.
    expect(maturedCycle(RULE, TZ, new Date('2027-01-10T01:00:00Z'))!.start.getTime()).toBe(a.start.getTime());
  });

  it('the day is the STORE’s, not the server’s: just before the store’s midnight is still yesterday', () => {
    // 2027-01-04 20:59 UTC = 23:59 in Damascus on the 4th → not yet; one minute later it is the 5th there.
    expect(maturedCycle(RULE, TZ, new Date('2027-01-04T20:59:00Z'))).toBeNull();
    expect(maturedCycle(RULE, TZ, new Date('2027-01-04T21:00:00Z'))?.index).toBe(0);
  });

  it('a zero wait pays the span the day it ends', () => {
    expect(maturedCycle({ ...RULE, settleLagDays: 0 }, TZ, new Date('2026-12-26T00:30:00Z'))?.index).toBe(0);
  });

  it('a rule with no wait written uses the owner’s 10', () => {
    expect(maturedCycle({ ...RULE, settleLagDays: null }, TZ, new Date('2027-01-04T12:00:00Z'))).toBeNull();
    expect(maturedCycle({ ...RULE, settleLagDays: null }, TZ, new Date('2027-01-05T12:00:00Z'))?.index).toBe(0);
  });

  it('a rule that is not well-formed has no span', () => {
    expect(maturedCycle({ ...RULE, periodDays: null }, TZ, new Date('2030-01-01'))).toBeNull();
    expect(maturedCycle({ ...RULE, periodAnchor: null }, TZ, new Date('2030-01-01'))).toBeNull();
    expect(maturedCycle({ ...RULE, periodDays: 1 }, TZ, new Date('2030-01-01'))).toBeNull();
  });
});

describe('cycleProblem', () => {
  it('only a «كل N يوم» rule carries the three fields', () => {
    expect(cycleProblem({ period: 'DAILY' })).toBeNull();
    expect(cycleProblem({ period: 'DAILY', periodDays: 14 })).not.toBeNull();
    expect(cycleProblem({ period: 'EVERY_N_DAYS', periodDays: 14, periodAnchor: '2026-12-12' })).toBeNull();
    expect(cycleProblem({ period: 'EVERY_N_DAYS', periodDays: 14 })).not.toBeNull();
  });
});

describe('maturedCycles — a job that was late still pays every matured span (up to 3)', () => {
  it('lists the newest and the ones before it, oldest first, never before the anchor', () => {
    const list = maturedCycles(RULE, TZ, new Date('2027-02-10T12:00:00Z'));
    expect(list.map((c) => c.index)).toEqual([0, 1, 2]);
    expect(list.length).toBeLessThanOrEqual(3);
    // On 5/1 only span 0 exists: nothing before the anchor is invented.
    expect(maturedCycles(RULE, TZ, new Date('2027-01-05T12:00:00Z')).map((c) => c.index)).toEqual([0]);
  });
});

describe('ruleCoversCycle — calendar days, not instants', () => {
  const cycle = maturedCycle(RULE, TZ, new Date('2027-01-05T12:00:00Z'))!;
  it('a rule that starts on the very day the span starts covers it (its date is UTC midnight, the span starts at the store’s midnight, hours earlier)', () => {
    expect(ruleCoversCycle({ effectiveFrom: new Date('2026-12-12T00:00:00.000Z'), effectiveTo: null }, cycle)).toBe(true);
  });
  it('a rule that starts a day later does not', () => {
    expect(ruleCoversCycle({ effectiveFrom: new Date('2026-12-13T00:00:00.000Z'), effectiveTo: null }, cycle)).toBe(false);
  });
  it('a rule whose last day is the span’s last day covers it; one day short does not', () => {
    expect(ruleCoversCycle({ effectiveFrom: new Date('2026-12-01T00:00:00.000Z'), effectiveTo: new Date('2026-12-25T00:00:00.000Z') }, cycle)).toBe(true);
    expect(ruleCoversCycle({ effectiveFrom: new Date('2026-12-01T00:00:00.000Z'), effectiveTo: new Date('2026-12-24T00:00:00.000Z') }, cycle)).toBe(false);
  });
});
