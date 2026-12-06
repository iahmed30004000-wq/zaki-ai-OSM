import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DUPLICATE_CANCEL_MARK } from '../../../duplicate-cancel';
import type { DuplicateDecision } from './decide';
import type { DuplicatePlan } from './plan';

/**
 * P7 — THE WRITER THAT REALLY CANCELS (`carry-out.ts`). The helper every cancel goes through (`endOrder`), the bookkeeping account and the notice are stand-ins; the writer's own choices are real.
 * Pinned: the plan is carried out as REJECTED / DUPLICATE_ORDER / «مكرر من طلب #…» with the mark in the log note and the version it read · an alert-only door or an empty plan writes nothing ·
 * an order that was confirmed or ended meanwhile, or that a girl is on now, is left alone (the girl is told) · a refused cancel is left as it was · the promised call-back is written on the kept
 * order as a line, never as a date · the notice carries order numbers and nothing of the customer · it never throws.
 */
const h = vi.hoisted(() => ({
  ended: [] as Record<string, unknown>[],
  refuse: new Set<string>(),
  notices: [] as Record<string, unknown>[],
  actor: { id: 'sys', role: 'COMPANY_ADMIN' } as { id: string; role: string } | null,
}));
vi.mock('../../../cart-order-stand-down', () => ({ bookkeepingActor: async () => h.actor }));
vi.mock('../../../order-cancel', () => ({
  endOrder: async (input: Record<string, unknown>) => {
    h.ended.push(input);
    return h.refuse.has(input.orderId as string) ? { ok: false, status: 409, code: 'VERSION_CONFLICT', error: 'x' } : { ok: true, afterCommit: async () => undefined };
  },
}));
vi.mock('../../../notification', () => ({ createNotification: async (n: Record<string, unknown>) => { h.notices.push(n); return 1; } }));

import { carryOutDuplicatePlan } from './carry-out';

type Row = { id: string; orderNumber: string; version: number; confirmationStatus: string; shippingStatus: string; claimedById: string | null; nextFollowUpAt: Date | null };
const rows = new Map<string, Row>();
const activities: { orderId: string; action: string; metadata: string }[] = [];
const skipped: Record<string, unknown>[] = [];
const client = {
  order: {
    findFirst: async ({ where }: { where: { id: string } }) => (rows.has(where.id) ? { id: where.id, orderNumber: rows.get(where.id)!.orderNumber } : null),
    findMany: async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((i) => rows.get(i)).filter(Boolean),
  },
  conversionDelivery: { updateMany: async (a: Record<string, unknown>) => { skipped.push(a); return { count: 1 }; } },
  orderActivity: { create: async ({ data }: { data: { orderId: string; action: string; metadata: string } }) => { activities.push(data); } },
} as never;

const row = (id: string, over: Partial<Row> = {}): Row => ({ id, orderNumber: `N-${id}`, version: 3, confirmationStatus: 'NEW', shippingStatus: 'NOT_READY', claimedById: null, nextFollowUpAt: null, ...over });
const plan = (over: Partial<DuplicatePlan> = {}): DuplicatePlan => ({ verdict: 'CANCEL_NEW', keepId: 'keep', cancelIds: ['a'], tellUserIds: [], handToUserId: null, askUserId: null, clearVariantOf: null, notifyFollowUp: false, callbackFromIds: [], ...over });
const decision = (p: DuplicatePlan | null, over: Partial<DuplicateDecision> = {}): DuplicateDecision => ({ door: 'PUBLIC_ORDER', facts: {} as never, ruleIds: ['r1'], verdict: p?.verdict ?? null, plan: p, executable: true, alerts: [], ...over });
const run = (d: DuplicateDecision) => carryOutDuplicatePlan(client, { companyId: 'c1', storeId: 's1', decision: d });

beforeEach(() => {
  h.ended.length = 0; h.refuse.clear(); h.notices.length = 0; h.actor = { id: 'sys', role: 'COMPANY_ADMIN' };
  rows.clear(); activities.length = 0; skipped.length = 0;
  rows.set('keep', row('keep'));
  rows.set('a', row('a'));
  rows.set('b', row('b'));
});

describe('what it cancels, and how', () => {
  it('ends the order through the one helper: REJECTED · DUPLICATE_ORDER · «مكرر من طلب #…» · the mark in the log note · the version it read · by the bookkeeping account', async () => {
    const out = await run(decision(plan()));
    expect(out).toEqual({ cancelled: ['a'], skipped: [] });
    expect(h.ended).toHaveLength(1);
    expect(h.ended[0]).toMatchObject({
      orderId: 'a', companyId: 'c1', storeId: 's1', kind: 'CANCEL', endAs: 'REJECTED', reason: 'DUPLICATE_ORDER', rejectionNote: 'مكرر من طلب #N-keep', expectedVersion: 3, by: { id: 'sys' },
    });
    expect(String(h.ended[0].logNote).startsWith(DUPLICATE_CANCEL_MARK)).toBe(true);
    expect(activities.find((x) => x.action === 'DUPLICATE_CANCELLED')).toMatchObject({ orderId: 'a' });
  });

  it('several: every one in the plan, each on its own version', async () => {
    rows.set('b', row('b', { version: 9 }));
    const out = await run(decision(plan({ cancelIds: ['a', 'b'] })));
    expect(out.cancelled).toEqual(['a', 'b']);
    expect(h.ended.map((e) => e.expectedVersion)).toEqual([3, 9]);
  });
});

describe('what it never does', () => {
  it.each([
    ['an alert-only door (the file import)', decision(plan(), { executable: false })],
    ['a verdict with no plan', decision(null)],
    ['a plan with nothing to cancel', decision(plan({ cancelIds: [] }))],
    ['a plan that keeps nobody', decision(plan({ keepId: null }))],
  ])('%s: nothing is written', async (_n, d) => {
    expect(await run(d)).toEqual({ cancelled: [], skipped: [] });
    expect(h.ended).toEqual([]);
    expect(h.notices).toEqual([]);
    expect(activities).toEqual([]);
  });

  it('an order confirmed or ended since the plan was made is left alone', async () => {
    rows.set('a', row('a', { confirmationStatus: 'CONFIRMED' }));
    rows.set('b', row('b', { confirmationStatus: 'REJECTED' }));
    const out = await run(decision(plan({ cancelIds: ['a', 'b'] })));
    expect(out.cancelled).toEqual([]);
    expect(out.skipped).toEqual([{ id: 'a', code: 'NOT_OPEN' }, { id: 'b', code: 'NOT_OPEN' }]);
    expect(h.ended).toEqual([]);
  });

  it('an order a girl is on NOW is not cancelled from under her — she is told', async () => {
    rows.set('a', row('a', { confirmationStatus: 'IN_PROGRESS', claimedById: 'g1' }));
    const out = await run(decision(plan()));
    expect(out).toEqual({ cancelled: [], skipped: [{ id: 'a', code: 'ON_IT' }] });
    expect(h.ended).toEqual([]);
    expect(h.notices).toHaveLength(1);
    expect(h.notices[0]).toMatchObject({ audience: { userIds: ['g1'] } });
    expect(String(h.notices[0].message)).toContain('ما انلغى');
  });

  it('a cancel the helper refuses (a press, a pull or a second cancel landed first) leaves the order as it was, and says so', async () => {
    h.refuse.add('a');
    const out = await run(decision(plan({ cancelIds: ['a', 'b'] })));
    expect(out).toEqual({ cancelled: ['b'], skipped: [{ id: 'a', code: 'REFUSED' }] });
    expect(activities.filter((x) => x.action === 'DUPLICATE_CANCELLED').map((x) => x.orderId)).toEqual(['b']);
  });

  it('no bookkeeping account, or an order that vanished: nothing happens', async () => {
    h.actor = null;
    expect(await run(decision(plan()))).toEqual({ cancelled: [], skipped: [] });
    h.actor = { id: 'sys', role: 'COMPANY_ADMIN' };
    rows.delete('a');
    expect(await run(decision(plan()))).toEqual({ cancelled: [], skipped: [{ id: 'a', code: 'GONE' }] });
  });

  it('never throws: a broken read is a quiet nothing', async () => {
    const broken = { order: { findFirst: async () => { throw new Error('db down'); } } } as never;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await carryOutDuplicatePlan(broken, { companyId: 'c1', storeId: 's1', decision: decision(plan()) })).toEqual({ cancelled: [], skipped: [] });
    spy.mockRestore();
  });
});

describe('the ad platform', () => {
  it('a conversion owed for the cancelled order that has not left yet is marked SKIPPED with the reason — only a PENDING one, only this order\'s', async () => {
    await run(decision(plan()));
    expect(skipped).toEqual([{ where: { companyId: 'c1', orderId: 'a', status: 'PENDING' }, data: { status: 'SKIPPED', nextAttemptAt: null, lastError: 'الطلب مكرر وانلغى بقاعدة المكرر — ما انرسل للإعلان' } }]);
  });

  it('an order the writer did not cancel keeps its conversion', async () => {
    h.refuse.add('a');
    await run(decision(plan()));
    expect(skipped).toEqual([]);
  });
});

describe('what it says and what it writes on the kept order', () => {
  it('the girl who held a cancelled order is told by ORDER NUMBERS only', async () => {
    rows.set('a', row('a', { claimedById: 'g2' }));
    await run(decision(plan()));
    expect(h.notices).toHaveLength(1);
    expect(h.notices[0]).toMatchObject({ audience: { userIds: ['g2'] }, type: 'SYSTEM_ALERT' });
    expect(String(h.notices[0].message)).toBe('الطلب (N-a) مكرر من طلب #N-keep وتم إلغاؤه — الطلب الباقي #N-keep');
  });

  it('the promised call-back is written on the kept order as a line (information) — and nothing moves in the queue', async () => {
    rows.set('a', row('a', { nextFollowUpAt: new Date('2026-12-03T10:00:00Z') }));
    await run(decision(plan()));
    const line = activities.find((x) => x.action === 'DUPLICATE_CALLBACK_NOTED');
    expect(line?.orderId).toBe('keep');
    expect(JSON.parse(line!.metadata)).toEqual({ promisedAt: ['2026-12-03T10:00:00.000Z'], fromOrderNumbers: ['N-a'] });
    expect(Object.keys(client as object)).toEqual(['order', 'conversionDelivery', 'orderActivity']);
  });

  it('the kept order is never handed to a girl here (that is the guard\'s door, not this writer\'s)', async () => {
    const src = (await import('node:fs')).readFileSync('src/lib/confirmation-center/rules-engine/duplicates/carry-out.ts', 'utf8');
    expect(src).not.toContain('handToUserId');
    expect(src.match(/\.update(Many)?\(/g)).toEqual(['.updateMany(']); // the one write besides the cancel: a pending conversion of the cancelled order
  });
});

describe('where it is called', () => {
  it('the one duplicates function carries the plan out AFTER the decision is on the order\'s history, and nowhere else does', async () => {
    const { readFileSync } = await import('node:fs');
    const intake = readFileSync('src/lib/confirmation-center/rules-engine/duplicates/intake.ts', 'utf8');
    expect(intake.indexOf('DUPLICATE_DECISION') > -1 && intake.indexOf('action: DECISION_ACTION')).toBeLessThan(intake.indexOf('carryOutDuplicatePlan(client'));
    const { execSync } = await import('node:child_process');
    const callers = execSync("grep -rl 'carryOutDuplicatePlan' src --include=*.ts --include=*.tsx | grep -v '\\.test\\.' | sort", { encoding: 'utf8' }).trim().split('\n');
    expect(callers).toEqual(['src/lib/confirmation-center/rules-engine/duplicates/carry-out.ts', 'src/lib/confirmation-center/rules-engine/duplicates/intake.ts']);
  });
});
