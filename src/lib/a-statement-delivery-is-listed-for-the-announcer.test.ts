/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-20 — THE PARCELS A COURIER STATEMENT DELIVERS ARE LISTED FOR THE ANNOUNCER, AND ONLY WHAT COMMITTED.
 *
 * The approval, «إغلاق المطابقة» and «سوّي الطلبات النظيفة» promote the in-flight parcels a statement settles to «مُسلَّم»
 * (`settleStatement`). With the company's option «تسليم ومرتجع المكاتب: مين بيسمع؟» on, the door hands a list (`delivered`) and
 * announces what is on it after its commit. Held here:
 *
 *   · each parcel the statement promoted is listed once, with the status it had;
 *   · a parcel the statement did NOT promote (delivered by hand already, or coming back) is not listed — it is not a new delivery;
 *   · with no list asked for (the option OFF) the close reads exactly what it always read;
 *   · the early step lists a slice only once its savepoint is released: a slice undone to its savepoint lists nothing.
 * ═══════════════════════════════════════════════════════════════════════
 */

vi.mock('./db', () => ({ db: {} }));
vi.mock('./commission', () => ({ markPayableForOrders: async () => undefined }));
vi.mock('./return-fee', () => ({ recordReturnFees: async () => new Map() }));
vi.mock('./shortfall', () => ({ proposeShortfalls: async () => ({ stop: null, charges: [], onCompany: [] }) }));
vi.mock('./stock-consumption', () => ({ consumeOrderStock: async () => ({ taken: 0, short: 0, alreadyDone: false }) }));
vi.mock('./erp/shadow', () => ({ primeShadowOrders: async () => undefined }));
vi.mock('./notify', () => ({ notify: async () => undefined }));

import { settleCleanLines, settleStatement, type CloseRow } from './statement-close';
import type { DeskMove } from './apps/desk-announce-mode';

const STATEMENT = { id: 'st1', reference: 'ST-1', currencyCode: 'JOD', createdAt: new Date('2026-12-01'), periodTo: new Date('2026-12-02') };
const row = (orderId: string): CloseRow => ({
  id: `m-${orderId}`, orderId, result: 'MATCHED', resolution: null, resolutionNote: null, resolvedById: null,
  statementAmount: 20, statementFee: 3, expectedAmount: 20, expectedFee: 3, appliedAt: null, order: { orderNumber: `ORD-${orderId}`, settlementMatches: [] },
});

function fakeTx(orders: Record<string, string>, opts: { breakOn?: string } = {}) {
  const selects: any[] = [];
  const tx: any = {
    $executeRaw: async () => 0,
    $queryRaw: async () => [{ value: '1s' }],
    order: {
      updateMany: async ({ where }: any) => ({ count: (where.id?.in ?? [where.id]).length }),
      findMany: async ({ where, select }: any) => {
        selects.push(select);
        const ids: string[] = where.id?.in ?? [];
        if (where.shippingStatus?.in) {
          return ids
            .filter((id) => where.shippingStatus.in.includes(orders[id]))
            .map((id) => ({ id, orderNumber: `ORD-${id}`, customerId: 'cu', ...(select.shippingStatus ? { shippingStatus: orders[id] } : {}) }));
        }
        return [];
      },
      update: async ({ where }: any) => {
        if (where.id === opts.breakOn) throw new Error('the fake database broke');
        return {};
      },
    },
    customer: { update: async () => ({}) },
    orderActivity: { create: async () => ({}) },
    settlementMatch: { updateMany: async ({ where }: any) => ({ count: where.orderId.in.length }) },
  };
  return { tx, selects };
}

const input = { companyId: 'c1', storeId: 's1', userId: 'u1', minorUnit: 2, statement: STATEMENT };

describe('settleStatement lists the parcels it delivers', () => {
  it('each parcel promoted to «مُسلَّم» is listed once, with the status it had; one delivered by hand already is not', async () => {
    const { tx } = fakeTx({ a: 'SHIPPED', b: 'OUT_FOR_DELIVERY', c: 'DELIVERED' });
    const delivered: DeskMove[] = [];
    const done = await settleStatement(tx, { ...input, matches: [row('a'), row('b'), row('c')], delivered });
    expect(done.deliveredCount).toBe(2);
    expect(delivered).toEqual([
      { orderId: 'a', from: 'SHIPPED', to: 'DELIVERED' },
      { orderId: 'b', from: 'OUT_FOR_DELIVERY', to: 'DELIVERED' },
    ]);
  });

  it('GUARD — no list asked for (the option OFF): the in-flight read selects exactly what it always selected', async () => {
    const { tx, selects } = fakeTx({ a: 'SHIPPED' });
    await settleStatement(tx, { ...input, matches: [row('a')] });
    expect(selects[0]).toEqual({ id: true, orderNumber: true, customerId: true });
  });
});

describe('the early step lists only the slices that went through', () => {
  it('a slice undone to its savepoint lists nothing; the slice before it is listed', async () => {
    // 25 orders a slice: the first slice delivers o0..o24, the second breaks on o30.
    const orders: Record<string, string> = {};
    for (let i = 0; i < 40; i++) orders[`o${i}`] = 'SHIPPED';
    const { tx } = fakeTx(orders, { breakOn: 'o30' });
    const delivered: DeskMove[] = [];
    const early = await settleCleanLines(tx, { ...input, matches: Object.keys(orders).map(row), delivered });
    expect(early.failed).toBe(true);
    expect(early.delivered).toBe(25);
    expect(delivered.map((m) => m.orderId)).toEqual(Object.keys(orders).slice(0, 25));
  });
});
