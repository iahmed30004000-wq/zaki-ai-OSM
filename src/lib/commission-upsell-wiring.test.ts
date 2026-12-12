import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** أب سيل — the accrual that pays it, «شغلي»'s line, and the doors that write and read the two columns. */
const { db } = vi.hoisted(() => ({
  db: {
    commissionRule: { findMany: vi.fn() },
    commissionEntry: { findFirst: vi.fn(), create: vi.fn() },
    user: { findMany: vi.fn(), findFirst: vi.fn() },
    order: { findMany: vi.fn(), count: vi.fn() },
    orderItem: { findMany: vi.fn() },
    store: { findFirst: vi.fn() },
  },
}));
vi.mock('./db', () => ({ db }));

import { accrueForPeriod } from './commission-period';
import { mySalesOf } from './commission-standing';

const span = { start: new Date('2026-12-12T00:00:00'), end: new Date('2026-12-13T00:00:00') };
const rule = (over: Record<string, unknown> = {}) => ({
  id: 'r1', storeId: 's1', appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'PER_ORDER', value: 500, currency: 'SYP', metric: 'UPSELL_UNITS', period: 'DAILY',
  tiers: null, minOrders: null, productId: null, countBy: null, effectiveFrom: new Date('2026-01-01'), effectiveTo: null, isActive: true, ...over,
});
// 3 delivered orders; A raised: order o1 1→3 (2 pieces), order o2 1→2 (1 piece); order o3 came with 3 (no entry quantity)
const items = [
  { orderId: 'o1', quantity: 3, entryQuantity: 1, deliveredQty: null },
  { orderId: 'o2', quantity: 2, entryQuantity: 1, deliveredQty: null },
];
const accrue = () => accrueForPeriod(db as never, { companyId: 'c1', storeId: 's1', span: 'DAILY', start: span.start, end: span.end, minorUnit: 0, currencyCode: 'USD' });

beforeEach(() => {
  vi.resetAllMocks();
  db.user.findMany.mockResolvedValue([{ id: 'A', role: 'CONFIRMATION_AGENT' }]);
  db.commissionEntry.findFirst.mockResolvedValue(null);
  db.commissionEntry.create.mockResolvedValue({});
  db.order.findMany.mockResolvedValue(['o1', 'o2', 'o3'].map((id) => ({ id, totalAmount: 5000, deliveryFee: 0 })));
  db.order.count.mockResolvedValue(3);
  db.orderItem.findMany.mockResolvedValue(items);
});

describe('the period accrual pays أب سيل from the rule\'s own number and currency', () => {
  it('«per piece» (no choice): 3 pieces × 500 = 1,500, written in SYP', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule()]);
    const r = await accrue();
    expect(r.amount).toBe(1500);
    expect(db.commissionEntry.create.mock.calls[0][0].data).toMatchObject({ userId: 'A', ruleId: 'r1', amount: 1500, counted: 3, currencyCode: 'SYP' });
  });
  it('«per delivered order»: 2 orders × 500 = 1,000', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ countBy: 'ORDER' })]);
    expect((await accrue()).amount).toBe(1000);
    expect(db.commissionEntry.create.mock.calls[0][0].data.counted).toBe(2);
  });
  it('nothing raised, nothing paid', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule()]);
    db.orderItem.findMany.mockResolvedValue([]);
    expect((await accrue()).created).toBe(0);
  });
});

describe('«شغلي» tells her her own أب سيل and كروس سيل so far', () => {
  const NOW = new Date('2026-12-12T15:00:00');
  beforeEach(() => {
    db.user.findFirst.mockResolvedValue({ role: 'CONFIRMATION_AGENT', commissionCurrency: null });
    db.store.findFirst.mockResolvedValue({ country: { minorUnit: 0, currencyCode: 'SYP' } });
  });
  it('one line per kind: the count and the money if the span closed now', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule(), rule({ id: 'r2', metric: 'CROSS_SELL_UNITS', value: 300, countBy: 'ORDER' })]);
    db.orderItem.findMany.mockResolvedValue(items);
    const lines = await mySalesOf(db as never, { companyId: 'c1', storeId: 's1', userId: 'A', now: NOW });
    expect(lines.map((l) => l.kind)).toEqual(['UPSELL', 'CROSS_SELL']);
    expect(lines[0]).toMatchObject({ count: 3, countBy: 'UNIT', byCurrency: [{ currencyCode: 'SYP', amount: 1500 }] });
  });
  it('no rule of the kind: nothing is promised, nothing is drawn', async () => {
    db.commissionRule.findMany.mockResolvedValue([]);
    expect(await mySalesOf(db as never, { companyId: 'c1', storeId: 's1', userId: 'A', now: NOW })).toEqual([]);
  });
  it('a rule that started inside the running span is promised nothing (the accrual pays only a rule in force for the whole span)', async () => {
    db.commissionRule.findMany.mockResolvedValue([rule({ effectiveFrom: new Date('2026-12-12T09:00:00') })]);
    expect(await mySalesOf(db as never, { companyId: 'c1', storeId: 's1', userId: 'A', now: NOW })).toEqual([]);
  });
  it('reads only HER rules (by her id, or her role) — never another person\'s figure', () => {
    const src = readFileSync('src/lib/commission-standing.ts', 'utf8');
    expect(src).toMatch(/appliesToUserId: params\.userId/);
    expect(src).toMatch(/userId: params\.userId, start, end/);
  });
});

describe('the doors', () => {
  const read = (f: string) => readFileSync(f, 'utf8');
  it('the line edit carries the stamp through the one helper, credited to the girl who ASKED', () => {
    const src = read('src/app/api/orders/[id]/route.ts');
    expect(src).toMatch(/stampLine\(kept, \{ productId: line\.productId, quantity: line\.quantity \}, viaRequest\?\.requestedById \?\? user\.id\)/);
    expect(src).toMatch(/carryStamp\(takeStored\(line\.productId\)/); // a direct save keeps what was earned
    expect(src).toMatch(/entryQuantity: true, raisedById: true/);
  });
  it('the save door and the editor only offer the option for the two metrics', () => {
    expect(read('src/app/api/settings/commission/route.ts')).toMatch(/COUNT_BY_METRICS\.includes\(input\.metric\)/);
    expect(read('src/components/screens/CommissionSettingsScreen.tsx')).toMatch(/COUNT_BY_METRICS\.includes\(metric\) && \(/);
  });
  it('the migration is additive: three nullable columns, nothing else', () => {
    const sql = read('prisma/migrations/20261212160000_upsell_units_count_by/migration.sql');
    const code = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(code.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(3);
    expect(code).not.toMatch(/ADD COLUMN[^;]*(NOT NULL|DEFAULT)/i); // every new column is nullable, no default
    expect(code).not.toMatch(/\bDROP\b|\bDELETE\b|\bUPDATE\b/i);
    expect(code.match(/CREATE INDEX IF NOT EXISTS/g)).toHaveLength(1); // the small partial index on raisedById
  });
});
