import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { ATTEMPT_SELECT, LINE_CAP, LINE_SELECT, ORDER_SELECT, deliveryOf, factsOfLine, readAllPulls, readRuleResults } from './read';
import type { Span } from './types';

/** An in-memory stand-in for the three tables the reader touches, answering only the filters the reader uses and recording the SELECT it was asked for. */
interface Line { id: string; orderId: string; userId: string; createdAt: Date; metadata: string | null }
interface OrderRow { id: string; confirmationStatus: string; shippingStatus: string; source: string | null; productId: string | null }
interface Attempt { orderId: string; createdAt: Date; result: string }

function world(lines: Line[], orders: OrderRow[], attempts: Attempt[]) {
  const asked: { table: string; select: Record<string, unknown>; where: unknown }[] = [];
  const pick = <T extends object>(row: T, select: Record<string, unknown>) => Object.fromEntries(Object.keys(select).map((k) => [k, (row as Record<string, unknown>)[k]]));
  const db = {
    orderClaimHistory: {
      findMany: async (a: { where: { createdAt: { gte: Date; lt: Date } }; select: Record<string, unknown>; take: number }) => {
        asked.push({ table: 'line', select: a.select, where: a.where });
        const inRange = lines.filter((l) => l.createdAt >= a.where.createdAt.gte && l.createdAt < a.where.createdAt.lt).sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime() || (y.id < x.id ? -1 : 1));
        return inRange.slice(0, a.take).map((l) => pick(l, a.select));
      },
    },
    order: {
      findMany: async (a: { where: { id: { in: string[] } }; select: Record<string, unknown> }) => {
        asked.push({ table: 'order', select: a.select, where: a.where });
        return orders.filter((o) => a.where.id.in.includes(o.id)).map((o) => pick(o, a.select));
      },
    },
    orderContactAttempt: {
      findMany: async (a: { where: { orderId: { in: string[] } }; select: Record<string, unknown> }) => {
        asked.push({ table: 'attempt', select: a.select, where: a.where });
        return attempts.filter((t) => a.where.orderId.in.includes(t.orderId)).sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime()).map((t) => pick(t, a.select));
      },
    },
  } as unknown as Pick<PrismaClient, 'orderClaimHistory' | 'order' | 'orderContactAttempt'>;
  return { db, asked };
}

const at = (day: number, h: number, m = 0) => new Date(Date.UTC(2026, 11, day, h, m)); // 1 Dec 2026 is a Tuesday
const meta = (why: string, rules?: string[]) => JSON.stringify({ why, ...(rules ? { engine: { rules } } : {}) });
const line = (id: string, orderId: string, userId: string, when: Date, metadata: string | null): Line => ({ id, orderId, userId, createdAt: when, metadata });
const ctx = { companyId: 'c1', storeId: 's1', timezone: 'UTC' };
const ask = (windows: Span[]) => ({ ruleId: 'R', from: at(1, 0), to: at(20, 0), windows });
const orderRow = (id: string, over: Partial<OrderRow> = {}): OrderRow => ({ id, confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', source: 'WEB', productId: 'p1', ...over });
// R was active 1–3 Dec; the baseline is what the same girl did in the same cell on 8 Dec (Tuesday).
const windows: Span[] = [{ fromMs: at(1, 0).getTime(), toMs: at(4, 0).getTime() }];

describe('readRuleResults', () => {
  const lines = [
    line('l1', 'o1', 'A', at(1, 9, 10), meta('NEW', ['R', 'OTHER'])),
    line('l1b', 'o1', 'A', at(2, 9, 10), meta('NEW', ['R'])), // the same order dealt again: counted once, from its first line
    line('l2', 'o2', 'A', at(8, 9, 20), meta('NEW')), // baseline: same girl, hour, weekday, bucket; the rule was not active
    line('l3', 'o3', 'A', at(1, 9, 30), meta('NEW')), // inside the rule's window — never baseline
    line('l4', 'o4', 'B', at(8, 9, 20), meta('NEW')), // another girl
    line('l5', 'o5', 'A', at(8, 14, 0), meta('NEW')), // another hour
    line('l6', 'o6', 'A', at(9, 9, 0), meta('NEW')), // another weekday
    line('l7', 'o7', 'A', at(8, 9, 40), meta('OLDEST')), // another bucket
    line('l8', 'o8', 'A', at(8, 9, 50), 'not json'), // an unreadable line is no rule's and no bucket's
  ];
  const orders = [
    orderRow('o1', { confirmationStatus: 'CONFIRMED', shippingStatus: 'DELIVERED' }), orderRow('o2', { confirmationStatus: 'CONFIRMED', shippingStatus: 'OUT_FOR_DELIVERY' }),
    ...['o3', 'o4', 'o5', 'o6', 'o7', 'o8'].map((id) => orderRow(id)),
  ];
  const attempts: Attempt[] = [
    { orderId: 'o1', createdAt: at(1, 9, 0), result: 'ANSWERED' }, // BEFORE the pull: not hers
    { orderId: 'o1', createdAt: at(1, 9, 12), result: 'OPENED' },
    { orderId: 'o1', createdAt: at(1, 9, 14), result: 'ANSWERED' },
    { orderId: 'o2', createdAt: at(8, 9, 25), result: 'NO_ANSWER' },
  ];

  it('the cohort is the orders the rule dealt, once each; the baseline is the same girl in the same cell outside the rule’s windows', async () => {
    const { db } = world(lines, orders, attempts);
    const r = await readRuleResults(db, ctx, ask(windows));
    expect(r.truncated).toBe(false);
    expect(r.cohort.map((o) => o.orderId)).toEqual(['o1']);
    expect(r.baseline.map((o) => o.orderId)).toEqual(['o2']);
    expect(r.cohort[0]).toMatchObject({ agentId: 'A', hour: 9, weekday: 2, dayKey: '2026-12-01', bucket: 'NEW', reached: true, confirmed: true, delivery: 'DELIVERED', firstCallMinutes: 2, source: 'WEB', productId: 'p1' });
    expect(r.baseline[0]).toMatchObject({ reached: false, confirmed: true, delivery: 'ON_THE_WAY', firstCallMinutes: 5 });
  });

  it('with no window to exclude, a pull inside the rule’s own days by the same girl and cell counts as baseline too (the line did not carry the rule)', async () => {
    const { db } = world(lines, orders, attempts);
    const r = await readRuleResults(db, ctx, ask([]));
    expect(r.baseline.map((o) => o.orderId)).toEqual(['o3', 'o2']);
  });

  it('the baseline looks back further than the cohort: an earlier week’s untagged pull is baseline, an earlier tagged line is never cohort', async () => {
    const week = [
      line('t1', 't1', 'A', at(8, 9, 10), meta('NEW', ['R'])), // the cohort, from 8 Dec
      line('t0', 't0', 'A', at(1, 9, 15), meta('NEW', ['R'])), // before `from`: neither cohort (too early) nor baseline (it carried the rule)
      line('b1', 'b1', 'A', at(1, 9, 20), meta('NEW')), // a week earlier, same girl, hour, weekday: baseline — but only if the reader looks back
    ];
    const { db } = world(week, ['t1', 't0', 'b1'].map((id) => orderRow(id)), []);
    const ask8 = { ruleId: 'R', from: at(8, 0), to: at(20, 0), windows: [{ fromMs: at(8, 0).getTime(), toMs: at(20, 0).getTime() }] };
    const without = await readRuleResults(db, ctx, ask8);
    const looking = await readRuleResults(db, ctx, { ...ask8, baselineFrom: at(1, 0) });
    expect(without.cohort.map((o) => o.orderId)).toEqual(['t1']);
    expect(without.baseline).toEqual([]);
    expect(looking.cohort.map((o) => o.orderId)).toEqual(['t1']);
    expect(looking.baseline.map((o) => o.orderId)).toEqual(['b1']);
  });

  it('a rule nobody was dealt through has an empty cohort and an empty baseline', async () => {
    const { db } = world(lines, orders, attempts);
    const r = await readRuleResults(db, ctx, { ...ask(windows), ruleId: 'NOPE' });
    expect(r).toEqual({ cohort: [], baseline: [], truncated: false });
  });

  it('asks for ids, codes and times ONLY: no customer field and no money in any SELECT', async () => {
    const { db, asked } = world(lines, orders, attempts);
    await readRuleResults(db, ctx, ask(windows));
    expect(Object.keys(LINE_SELECT).sort()).toEqual(['createdAt', 'metadata', 'orderId', 'userId']);
    expect(Object.keys(ORDER_SELECT).sort()).toEqual(['confirmationStatus', 'id', 'productId', 'shippingStatus', 'source']);
    expect(Object.keys(ATTEMPT_SELECT).sort()).toEqual(['createdAt', 'orderId', 'result']);
    expect(asked.map((a) => a.table).sort()).toEqual(['attempt', 'line', 'order']);
    const keys = asked.flatMap((a) => Object.keys(a.select));
    expect(keys.filter((k) => /name|phone|mobile|address|email|note|customer|amount|price|total|currency|cost|value|money/i.test(k))).toEqual([]);
  });

  it('is bounded: past the cap the newest lines are read and it says so', async () => {
    const many = Array.from({ length: LINE_CAP + 1 }, (_, i) => line(`m${i}`, `x${i}`, 'A', new Date(at(1, 0).getTime() + i * 1000), meta('NEW', ['R'])));
    const { db } = world(many, many.map((l) => orderRow(l.orderId)), []);
    const r = await readRuleResults(db, ctx, ask(windows));
    expect(r.truncated).toBe(true);
    expect(r.cohort).toHaveLength(LINE_CAP);
    expect(r.cohort.some((o) => o.orderId === 'x0')).toBe(false); // the oldest was left out
    expect(r.cohort.some((o) => o.orderId === `x${LINE_CAP}`)).toBe(true);
  });
});

describe('the small parsers', () => {
  it('a line says its rules and its bucket; garbage says nothing', () => {
    expect(factsOfLine(meta('PROMISE', ['R']))).toEqual({ rules: ['R'], bucket: 'DEFERRED_DUE' });
    expect(factsOfLine(meta('RETRY_DUE'))).toEqual({ rules: [], bucket: 'NO_ANSWER_DUE' });
    expect(factsOfLine(JSON.stringify({ engine: { rules: ['R', 5] } }))).toEqual({ rules: ['R'], bucket: null });
    expect(factsOfLine(null)).toEqual({ rules: [], bucket: null });
    expect(factsOfLine('{')).toEqual({ rules: [], bucket: null });
  });
  it('delivery: only a confirmed order has a delivery state; the final ones are final', () => {
    expect(deliveryOf(false, 'DELIVERED')).toBe('NONE');
    expect(deliveryOf(true, 'PARTIALLY_DELIVERED')).toBe('DELIVERED');
    expect(deliveryOf(true, 'RETURNED')).toBe('FAILED');
    expect(deliveryOf(true, 'OUT_FOR_DELIVERY')).toBe('ON_THE_WAY');
    expect(deliveryOf(true, 'NOT_READY')).toBe('ON_THE_WAY');
  });
});

describe('readAllPulls (RE5c) — the same reader, every pull, each order once with the rules that dealt it', () => {
  it('keeps the first line of each order in the range and its rules, and answers only orders of the store', async () => {
    const lines = [line('a1', 'o1', 'A', at(2, 9, 0), meta('NEW', ['R', 'S'])), line('a2', 'o1', 'A', at(3, 9, 0), meta('NEW')), line('a3', 'o2', 'B', at(2, 10, 0), meta('OLDEST')), line('a4', 'o9', 'B', at(2, 11, 0), meta('NEW'))];
    const orders = [orderRow('o1', { confirmationStatus: 'CONFIRMED' }), orderRow('o2')]; // o9 belongs to another store: the order read does not answer it
    const { db, asked } = world(lines, orders, []);
    const { orders: got, truncated } = await readAllPulls(db, ctx, { from: at(1, 0), to: at(20, 0) });
    expect(truncated).toBe(false);
    expect(got.map((o) => [o.orderId, o.rules, o.confirmed, o.bucket, o.hour])).toEqual([['o1', ['R', 'S'], true, 'NEW', 9], ['o2', [], false, 'NO_ANSWER_DUE', 10]]);
    expect(asked.filter((a) => a.table === 'line')).toHaveLength(1);
    expect(asked.find((a) => a.table === 'order')?.select).toEqual(ORDER_SELECT);
  });
});
