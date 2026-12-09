import { describe, expect, it, vi } from 'vitest';
import { readCardFacts, type HeldFactRow } from './confirmation-card-facts-read';

/**
 * DEFINITION OF DONE — the desk's case lines come from THREE reads for the whole desk (never one per card), each card gets the
 * case it is in (callback › win-back › deferred › no-answer › none), a live twin adds the red line to any of them, and an order
 * with nothing to say has no entry. No customer name/phone/address is selected anywhere.
 */

const NOW = new Date('2026-12-09T10:00:00Z');
const base = { postponedUntil: null, postponePreferredTime: null, postponeCount: 0, noAnswerCount: 0, claimedAt: new Date('2026-12-09T05:00:00Z') };
const row = (id: string, over: Partial<HeldFactRow> = {}): HeldFactRow => ({ id, confirmationStatus: 'PENDING', ...base, ...over });

function client(parts: { attempts?: unknown[]; status?: unknown[]; flags?: unknown[]; twins?: unknown[] }) {
  return {
    orderContactAttempt: { findMany: vi.fn(async () => parts.attempts ?? []) },
    orderStatusLog: { findMany: vi.fn(async () => parts.status ?? []) },
    orderActivity: { findMany: vi.fn(async () => parts.flags ?? []) },
    order: { findMany: vi.fn(async () => parts.twins ?? []) },
  };
}
const ctx = { now: NOW, timeZone: 'Asia/Amman', winbacks: new Map(), closesOnNext: new Map<string, boolean>() };
const run = (c: ReturnType<typeof client>, rows: HeldFactRow[], over: Partial<typeof ctx> = {}) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readCardFacts(c as any, { companyId: 'co' }, rows, { ...ctx, ...over });

describe('readCardFacts', () => {
  it('reads once per table for the whole desk, however many cards, and selects no customer field', async () => {
    const c = client({});
    const rows = Array.from({ length: 40 }, (_, i) => row(`o${i}`, { confirmationStatus: i % 2 ? 'POSTPONED' : 'PENDING' }));
    await run(c, rows);
    expect(c.orderContactAttempt.findMany).toHaveBeenCalledTimes(1);
    expect(c.orderStatusLog.findMany).toHaveBeenCalledTimes(1);
    expect(c.orderActivity.findMany).toHaveBeenCalledTimes(1);
    expect(c.order.findMany).not.toHaveBeenCalled();
    expect(JSON.stringify(c.orderContactAttempt.findMany.mock.calls)).not.toMatch(/phone|fullName|address/i);
  });

  it('an empty desk reads nothing', async () => {
    const c = client({});
    expect((await run(c, [])).size).toBe(0);
    expect(c.orderContactAttempt.findMany).not.toHaveBeenCalled();
  });

  it('a new order with nothing behind it has no entry', async () => {
    const out = await run(client({}), [row('o1')]);
    expect(out.has('o1')).toBe(false);
  });

  it('a no-answer order says who rang last', async () => {
    const c = client({ attempts: [{ orderId: 'o1', result: 'NO_ANSWER', contactMethod: 'PHONE', createdAt: new Date('2026-12-09T07:05:00Z'), employee: { name: 'سلمى' } }] });
    const out = await run(c, [row('o1', { noAnswerCount: 1 })]);
    expect(out.get('o1')!.lines.map((l) => l.value).join(' ')).toContain('سلمى');
  });

  it('a postponed order says who put it off', async () => {
    const c = client({ status: [{ orderId: 'o1', createdAt: new Date('2026-12-08T10:00:00Z'), note: null, changer: { name: 'رنا' } }] });
    const out = await run(c, [row('o1', { confirmationStatus: 'POSTPONED', postponedUntil: new Date('2026-12-09T11:00:00Z'), postponeCount: 2 })]);
    const text = out.get('o1')!.lines.map((l) => `${l.label}: ${l.value}`).join('\n');
    expect(text).toContain('رنا');
    expect(text).toContain('مرات التأجيل');
  });

  it('the customer’s own call wins over the case: no calling buttons, and the caller of the last try is named', async () => {
    const c = client({
      attempts: [
        { orderId: 'o1', result: 'CUSTOMER_CALLBACK', contactMethod: 'PHONE', createdAt: new Date('2026-12-09T08:00:00Z'), employee: null },
        { orderId: 'o1', result: 'NO_ANSWER', contactMethod: 'PHONE', createdAt: new Date('2026-12-09T06:00:00Z'), employee: { name: 'سلمى' } },
      ],
    });
    const out = await run(c, [row('o1', { noAnswerCount: 1 })]);
    expect(out.get('o1')!.callback).toBe(true);
    expect(out.get('o1')!.lines.map((l) => l.value).join(' ')).toContain('سلمى');
  });

  it('a callback from BEFORE she took the order is not a callback hold', async () => {
    const c = client({ attempts: [{ orderId: 'o1', result: 'CUSTOMER_CALLBACK', contactMethod: 'PHONE', createdAt: new Date('2026-12-09T03:00:00Z'), employee: null }] });
    const out = await run(c, [row('o1')]);
    expect(out.get('o1')?.callback).not.toBe(true);
  });

  it('a live twin adds the red line (and a dead one adds none)', async () => {
    const flags = [{ orderId: 'o1', metadata: JSON.stringify({ twins: [{ id: 't1', orderNumber: 'ORD-26-0002' }] }) }];
    const live = await run(client({ flags, twins: [{ id: 't1', confirmationStatus: 'PENDING', shippingStatus: null }] }), [row('o1')]);
    expect(live.get('o1')!.duplicate).toBeTruthy();
    expect(live.get('o1')!.lines.some((l) => l.danger && l.href?.includes('t1'))).toBe(true);
    const dead = await run(client({ flags, twins: [{ id: 't1', confirmationStatus: 'CANCELLED', shippingStatus: null }] }), [row('o1')]);
    expect(dead.has('o1')).toBe(false);
  });

  it('the last attempt is flagged only where the plan says the next miss closes it', async () => {
    const c = client({ attempts: [{ orderId: 'o1', result: 'NO_ANSWER', contactMethod: 'PHONE', createdAt: new Date('2026-12-09T07:05:00Z'), employee: { name: 'سلمى' } }] });
    const rows = [row('o1', { noAnswerCount: 4 })];
    expect((await run(c, rows, { closesOnNext: new Map([['o1', true]]) })).get('o1')!.lastAttempt).toContain('آخر محاولة');
    expect((await run(c, rows)).get('o1')!.lastAttempt).toBeUndefined();
  });
});
