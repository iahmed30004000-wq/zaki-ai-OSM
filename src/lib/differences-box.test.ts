import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('./couriers', () => ({ isAutomated: (p: { apiEnabled?: boolean; code?: string }) => !!p.apiEnabled && p.code !== 'MANUAL' }));

import { listDifferences, lineKind, missingFromStatements, notPickedUp, returnsNotReceived, sortDifferences, type DiffRow } from './differences-box';
import { DIFFERENCES_OFF, differencesNumber, parseDifferencesSettings, type DifferencesSettings } from './differences-box-settings';

/**
 * «الفروقات» (item د): the box reads, sorts and counts — and with the switch off, or a number empty, reads nothing at all.
 */

const ON: DifferencesSettings = { enabled: true, returnHandoverDays: 2, pickupHours: 48, missingStatementDays: 7 };
const NOW = new Date('2026-12-27T12:00:00Z');
const HOUR = 3_600_000;

/** A client whose every read is a spy: a test of «nothing is read» counts the calls. */
function fakeClient(over: Record<string, Record<string, unknown>> = {}) {
  const base: Record<string, Record<string, ReturnType<typeof vi.fn>>> = {
    settlementMatch: { findMany: vi.fn(async () => []) },
    order: { findMany: vi.fn(async () => []) },
    orderActivity: { findMany: vi.fn(async () => []) },
    statementLine: { findMany: vi.fn(async () => []) },
    deliveryProvider: { findMany: vi.fn(async () => []) },
    courierStatement: { findMany: vi.fn(async () => []) },
    company: { findUnique: vi.fn(async () => ({ settings: null })) },
  };
  for (const [model, methods] of Object.entries(over)) Object.assign(base[model], methods);
  return base;
}
const calls = (c: ReturnType<typeof fakeClient>) => Object.values(c).flatMap((m) => Object.values(m)).reduce((n, f) => n + f.mock.calls.length, 0);

describe('the kind of an open line is read from our status, the courier\'s word and the rule — never a note', () => {
  it.each([
    ['RETURNED', 'DELIVERED', null, 'FIX_RETURNED_DELIVERED'],
    ['RETURN_REQUESTED', 'DELIVERED', null, 'FIX_RETURNED_DELIVERED'],
    ['RETURNED', 'PARTIAL', null, 'FIX_RETURNED_PARTIAL'],
    ['DELIVERED', 'RETURNED', null, 'UNDO_DELIVERY'],
    ['PARTIALLY_DELIVERED', 'RETURNED', null, 'UNDO_DELIVERY'],
    ['DELIVERED', 'DELIVERED', 'ACK', 'ACK'],
    ['DELIVERED', 'DELIVERED', null, 'EXPLAIN'],
    ['SHIPPED', null, null, 'EXPLAIN'],
  ] as const)('ours %s, the courier says %s, the rule says %s → %s', (shippingStatus, word, says, kind) => {
    expect(lineKind({ shippingStatus, word, says })).toBe(kind);
  });
});

describe('the switch and the numbers come down off and empty', () => {
  it('a missing key, a broken value or a string «true» is off, and every number empty', () => {
    expect(parseDifferencesSettings(undefined)).toEqual(DIFFERENCES_OFF);
    expect(parseDifferencesSettings({ enabled: 'true', pickupHours: 48 })).toEqual({ ...DIFFERENCES_OFF, pickupHours: 48 });
    expect(parseDifferencesSettings({ enabled: true, returnHandoverDays: 0, pickupHours: 2.5, missingStatementDays: 999 })).toEqual({ ...DIFFERENCES_OFF, enabled: true });
  });
  it('a number is a whole number inside its limits, or empty', () => {
    expect(differencesNumber('pickupHours', '48')).toBe(48);
    expect(differencesNumber('pickupHours', 721)).toBeNull();
    expect(differencesNumber('returnHandoverDays', '')).toBeNull();
    expect(differencesNumber('missingStatementDays', -1)).toBeNull();
  });
});

describe('off is today: nothing is read', () => {
  it('the switch off → an empty box and not one query', async () => {
    const c = fakeClient();
    expect(await listDifferences(c as never, { companyId: 'c1', storeId: 's1', minorUnit: 2, settings: DIFFERENCES_OFF, now: NOW })).toEqual({ rows: [], count: 0, truncated: false });
    expect(calls(c)).toBe(0);
  });
  it('a number empty → its kind reads nothing', async () => {
    const c = fakeClient();
    const empty = { ...ON, returnHandoverDays: null, pickupHours: null, missingStatementDays: null };
    const input = { companyId: 'c1', storeId: 's1', settings: empty, now: NOW };
    expect((await returnsNotReceived(c as never, input)).rows).toEqual([]);
    expect((await notPickedUp(c as never, input)).rows).toEqual([]);
    expect((await missingFromStatements(c as never, input)).rows).toEqual([]);
    expect(calls(c)).toBe(0);
  });
});

describe('«ما طلع مع الشركة» is asked only of a LINKED courier\'s parcels, and only while the courier said nothing', () => {
  const shippedAt = new Date(NOW.getTime() - 60 * HOUR);
  const polled = new Date(NOW.getTime() - HOUR);
  const orders = [
    { id: 'o1', orderNumber: 'N1', totalAmount: 30, shippedAt, trackingNumber: 'B1', merchantRef: null, deliveryProviderId: 'p1', courierPolledAt: polled },
    { id: 'o2', orderNumber: 'N2', totalAmount: 40, shippedAt, trackingNumber: 'B2', merchantRef: null, deliveryProviderId: 'p1', courierPolledAt: polled },
    { id: 'o3', orderNumber: 'N3', totalAmount: 50, shippedAt, trackingNumber: 'B3', merchantRef: null, deliveryProviderId: 'p1', courierPolledAt: polled },
    // Never asked since the hand-over: its silence is nobody's word.
    { id: 'o4', orderNumber: 'N4', totalAmount: 60, shippedAt, trackingNumber: 'B4', merchantRef: null, deliveryProviderId: 'p1', courierPolledAt: new Date(shippedAt.getTime() - HOUR) },
    { id: 'o5', orderNumber: 'N5', totalAmount: 70, shippedAt, trackingNumber: 'B5', merchantRef: null, deliveryProviderId: 'p1', courierPolledAt: null },
  ];
  it('a courier with no link → nothing is listed («شركة مش مربوطة: كل شي مثل اليوم»)', async () => {
    const c = fakeClient({ deliveryProvider: { findMany: vi.fn(async () => [{ id: 'p1', code: 'MANUAL', apiEnabled: true }]) } });
    expect((await notPickedUp(c as never, { companyId: 'c1', storeId: 's1', settings: ON, now: NOW })).rows).toEqual([]);
    expect(c.order.findMany).not.toHaveBeenCalled();
  });
  it('a parcel the courier moved since the hand-over, one a statement names, or one never asked about since, is not listed', async () => {
    const c = fakeClient({
      deliveryProvider: { findMany: vi.fn(async () => [{ id: 'p1', code: 'BASHA', apiEnabled: true }]) },
      order: { findMany: vi.fn(async () => orders) },
      orderActivity: { findMany: vi.fn(async () => [{ orderId: 'o1', createdAt: new Date(shippedAt.getTime() + HOUR) }]) },
      statementLine: { findMany: vi.fn(async () => [{ id: 'l1', statementId: 'st1', barcode: 'B2', merchantRef: null }]) },
      settlementMatch: { findMany: vi.fn(async () => [{ statementLineId: 'l1', result: 'MATCHED' }]) },
    });
    const got = await notPickedUp(c as never, { companyId: 'c1', storeId: 's1', settings: ON, now: NOW });
    expect(got.rows.map((r) => r.orderNumber)).toEqual(['N3']);
    // Asked of SHIPPED parcels handed over at least 48 hours ago, of the linked courier only.
    const where = (c.order.findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(where).toMatchObject({ shippingStatus: 'SHIPPED', deliveryProviderId: { in: ['p1'] }, trackingNumber: { not: null }, shippedAt: { lte: new Date(NOW.getTime() - 48 * HOUR) } });
  });

  it('a line written at zero for a parcel that came back (EXCLUDED) names nothing — the sweep\'s rule', async () => {
    const c = fakeClient({
      deliveryProvider: { findMany: vi.fn(async () => [{ id: 'p1', code: 'BASHA', apiEnabled: true }]) },
      order: { findMany: vi.fn(async () => orders.slice(1, 2)) },
      statementLine: { findMany: vi.fn(async () => [{ id: 'l1', statementId: 'st1', barcode: 'B2', merchantRef: null }]) },
      settlementMatch: { findMany: vi.fn(async () => [{ statementLineId: 'l1', result: 'EXCLUDED' }]) },
    });
    expect((await notPickedUp(c as never, { companyId: 'c1', storeId: 's1', settings: ON, now: NOW })).rows.map((r) => r.orderNumber)).toEqual(['N2']);
  });
});

describe('a press that hands the work on makes the row wait, and a waiting row is not counted', () => {
  it('«مهمة للمخزن» pressed yesterday → under «بانتظار غيرك», the count is the others', async () => {
    const back = new Date(NOW.getTime() - 3 * 24 * HOUR);
    const c = fakeClient({
      order: {
        findMany: vi.fn(async (q: { where: { shippingStatus?: unknown } }) =>
          q.where.shippingStatus === 'RETURNED'
            ? [
                { id: 'r1', orderNumber: 'R1', totalAmount: 10, returnedAt: back, updatedAt: back },
                { id: 'r2', orderNumber: 'R2', totalAmount: 20, returnedAt: back, updatedAt: back },
              ]
            : []
        ),
      },
      orderActivity: { findMany: vi.fn(async () => [{ orderId: 'r1', createdAt: new Date(NOW.getTime() - 24 * HOUR) }]) },
    });
    const box = await listDifferences(c as never, { companyId: 'c1', storeId: 's1', minorUnit: 2, settings: { ...ON, pickupHours: null, missingStatementDays: null }, now: NOW });
    expect(box.rows.map((r) => [r.orderNumber, !!r.waitingSince])).toEqual([['R2', false], ['R1', true]]);
    expect(box.count).toBe(1);
  });
});

describe('one order, one row', () => {
  it('an order with an open line is not listed again as an order kind, nor counted twice', async () => {
    const back = new Date(NOW.getTime() - 3 * 24 * HOUR);
    const c = fakeClient({
      courierStatement: { findMany: vi.fn(async () => [{ id: 'st1', reference: 'K-1', deliveryProviderId: 'p1', fileHash: 'abc' }]) },
      settlementMatch: {
        findMany: vi.fn(async () => [
          { id: 'm1', orderId: 'r1', expectedAmount: 0, statementAmount: 25, statementId: 'st1', statementLine: { status: 'Delivered' }, order: { orderNumber: 'R1', shippingStatus: 'RETURNED' } },
        ]),
      },
      order: { findMany: vi.fn(async () => [{ id: 'r1', orderNumber: 'R1', totalAmount: 25, returnedAt: back, updatedAt: back }]) },
    });
    const box = await listDifferences(c as never, { companyId: 'c1', storeId: 's1', minorUnit: 2, settings: { ...ON, pickupHours: null, missingStatementDays: null }, now: NOW });
    expect(box.rows.map((r) => [r.orderNumber, r.matchId])).toEqual([['R1', 'm1']]);
    expect(box.count).toBe(1);
  });
});

describe('sorted by the amount, largest first', () => {
  it('the same amount: the oldest first; then by order number', () => {
    const r = (id: string, amount: number, since: string | null): DiffRow => ({ kind: 'EXPLAIN', id, orderId: id, orderNumber: id, amount, statement: null, matchId: null, since, waitingSince: null });
    expect(sortDifferences([r('a', 5, null), r('b', 9, null), r('c', 5, '2026-12-01'), r('d', 5, '2026-11-01')]).map((x) => x.id)).toEqual(['b', 'a', 'd', 'c']);
  });
});

describe('the box writes no money and names no customer (source)', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
  const files = [
    'src/lib/differences-box.ts',
    'src/lib/differences-act.ts',
    'src/lib/differences-box-settings.ts',
    'src/lib/jobs/definitions/differences-digest.ts',
    'src/app/api/finance/differences/route.ts',
    'src/app/api/finance/differences/act/route.ts',
  ];
  it.each(files)('%s never touches a wallet, a receipt or a movement', (f) => {
    expect(read(f)).not.toMatch(/wallet\w*\s*\.\s*(create|update|upsert|delete)|walletMovement|statementReceipt|cashbox/i);
  });
  it.each(files)('%s reads no customer\'s name or phone', (f) => {
    expect(read(f)).not.toMatch(/customerName|customerPhone|receiverName|receiverPhone|customer\s*:\s*\{/);
  });
});
