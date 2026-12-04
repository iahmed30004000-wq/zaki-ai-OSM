import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dryRun } from './dry-run';
import { DryRunStopped } from './simulate';
import { LIMITS_AR, headlineAr } from './words';
import { NOTHING, agent, at, document, order, pull, rule, world } from './fixtures';

/**
 * RE5a1 — THE PURE DRY RUN. Identical documents ⇒ no difference; a rule that moves a bucket ⇒ the exact expected hourly shift; deterministic; the limits are in words; no customer field.
 */

const a1 = agent('a1');
const a2 = agent('a2');
const news = [order('n1', { arrivalMs: at(9), createdAtMs: at(9) }), order('n2', { arrivalMs: at(9, 5), createdAtMs: at(9, 5) }), order('n3', { arrivalMs: at(10), createdAtMs: at(10) })];
const retries = [
  order('r1', { bucket: 'NO_ANSWER_DUE', confirmationStatus: 'NO_ANSWER', attempts: 1, arrivalMs: at(8), createdAtMs: at(7) }),
  order('r2', { bucket: 'NO_ANSWER_DUE', confirmationStatus: 'NO_ANSWER', attempts: 1, arrivalMs: at(8), createdAtMs: at(7, 30) }),
];
const day = () => world({ agents: [a1, a2], orders: [...news, ...retries], pulls: [pull('a1', 9, 10), pull('a1', 9, 20), pull('a2', 9, 30), pull('a1', 10, 5)] });
const retriesFirst = document([rule('retries-first', { then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE', 'NEW'] }] })], ['a1']);

describe('the dry run', () => {
  it('identical documents give no difference at all', () => {
    const r = dryRun(day(), retriesFirst, retriesFirst);
    expect(r.differs).toBe(false);
    expect(r.headlines).toEqual([]);
    expect(r.a).toEqual(r.b);
    const none = dryRun(day(), NOTHING, NOTHING);
    expect(none.differs).toBe(false);
  });

  it('a rule that moves a bucket moves exactly the hourly pulls it should', () => {
    const r = dryRun(day(), NOTHING, retriesFirst);
    // A (today's base): a1 takes n1 at 09:10 and n2 at 09:20; at 09:30 nothing new is left (n3 comes at 10:00), so a2 takes the old retry r1; a1 at 10:05 takes n3.
    expect(r.a.hours[9].byAgent).toEqual({ a1: { NEW: 2 }, a2: { NO_ANSWER_DUE: 1 } });
    expect(r.a.hours[10].byAgent).toEqual({ a1: { NEW: 1 } });
    // B: a1's buckets are the retries first, then new: r1 and r2 at 09:10 / 09:20 — a2 (no rule) takes a new one at 09:30; a1 at 10:05 takes a new one.
    expect(r.b.hours[9].byAgent).toEqual({ a1: { NO_ANSWER_DUE: 2 }, a2: { NEW: 1 } });
    expect(r.b.hours[10].byAgent).toEqual({ a1: { NEW: 1 } });
    expect(r.differs).toBe(true);
    expect(r.a.byAgent.a1).toEqual({ NEW: 3, DEFERRED_DUE: 0, NO_ANSWER_DUE: 0 });
    expect(r.b.byAgent.a1).toEqual({ NEW: 1, DEFERRED_DUE: 0, NO_ANSWER_DUE: 2 });
    const first = r.headlines[0];
    expect(first).toMatchObject({ kind: 'AGENT_BUCKET', agentId: 'a1', bucket: 'NEW', a: 3, b: 1 });
    expect(headlineAr(first, () => 'موظفة تجريبية 1')).toBe('موظفة تجريبية 1 كانت رح تسحب 1 من «الجديد» بدل 3');
  });

  it('is deterministic: the same world and documents give the very same answer', () => {
    const one = dryRun(day(), NOTHING, retriesFirst);
    const two = dryRun(day(), NOTHING, retriesFirst);
    expect(JSON.stringify(two)).toBe(JSON.stringify(one));
    // The order of the lists does not matter.
    const shuffled = world({ agents: [a2, a1], orders: [...retries, ...news].reverse(), pulls: [...day().pulls].reverse() });
    expect(JSON.stringify(dryRun(shuffled, NOTHING, retriesFirst).b.hours)).toBe(JSON.stringify(one.b.hours));
  });

  it('counts the waits: an order untaken by the end of the day is counted to the end of the day', () => {
    const w = world({ agents: [a1], orders: [order('late', { arrivalMs: at(23), createdAtMs: at(23) })], pulls: [pull('a1', 9)] });
    const r = dryRun(w, NOTHING, NOTHING);
    expect(r.a.wait).toMatchObject({ orders: 1, untaken: 1, medianMin: 60, over: 1 });
    expect(r.a.hours[9].dry.NEW).toBe(1);
  });

  it('a layer that restricts a girl to a bucket with nothing leaves her with nothing — and says the bucket ran dry', () => {
    const onlyDeferred = document([rule('restrict', { blend: 'REPLACE', then: [{ action: 'PULL', buckets: ['DEFERRED_DUE'] }] })], ['a1']);
    const r = dryRun(day(), NOTHING, onlyDeferred);
    expect(r.b.byAgent.a1?.NEW ?? 0).toBe(0);
    expect(r.b.dry.DEFERRED_DUE).toBeGreaterThan(0);
    expect(r.b.nothing).toBeGreaterThan(0);
    expect(r.b.uncoveredHours.NEW).toBe(0); // a2 is on shift and nothing is said to her
  });

  it('a rule that leaves «الجديد» to nobody is a coverage gap in every hour of the day', () => {
    const w = world({ agents: [a1], orders: news, pulls: [pull('a1', 9)] });
    const gap = document([rule('gap', { then: [{ action: 'PULL', buckets: ['NO_ANSWER_DUE'] }] })], ['a1']);
    const r = dryRun(w, NOTHING, gap);
    expect(r.a.uncoveredHours.NEW).toBe(0);
    expect(r.b.uncoveredHours.NEW).toBe(24);
    expect(r.headlines.find((h) => h.kind === 'COVERAGE')).toMatchObject({ bucket: 'NEW', a: 0, b: 24 });
  });

  it('flags a small sample and carries the reader\'s truncation', () => {
    const r = dryRun(world({ agents: [a1], orders: news, pulls: [pull('a1', 9)], truncated: { orders: true, pulls: false } }), NOTHING, NOTHING);
    expect(r.smallSample).toBe(true);
    expect(r.truncated).toEqual({ orders: true, pulls: false });
  });

  it('stops when the caller\'s budget says so', () => {
    expect(() => dryRun(day(), NOTHING, retriesFirst, undefined, () => true)).toThrow(DryRunStopped);
  });

  it('states the limits of the method in words', () => {
    expect(LIMITS_AR.length).toBeGreaterThanOrEqual(4);
    expect(LIMITS_AR[0]).toContain('تقريب');
    expect(LIMITS_AR.join(' ')).toContain('حد اليد');
  });
});

describe('privacy: no customer field exists in the dry run', () => {
  const FILES = ['world.ts', 'simulate.ts', 'dry-run.ts', 'words.ts', 'read-yesterday.ts'];
  const source = (f: string) => readFileSync(join(process.cwd(), 'src/lib/confirmation-center/rules-engine/dryrun', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const f of FILES) {
    it(`${f} names no customer, phone or address`, () => {
      expect(source(f)).not.toMatch(/customer|phone|address|mobile|whatsapp|\bname\b/i);
    });
  }
});
