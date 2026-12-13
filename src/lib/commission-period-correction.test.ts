import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A RETURNED ORDER TAKES ITS SHARE OUT OF THE PERIOD ENTRY (CM-P1).
 *
 * The worked case (owner's numbers): a girl delivered 22 orders on the day, at 500 each — her period entry was written for 11,000. One of the 22 comes back.
 * Before: the entry stayed at 11,000, payable. After: 11,000 is reversed (a negative row — the original is never changed) and a replacement for 21 × 500 = 10,500 takes
 * its place. The only order counted comes back → the reversal alone. A PAID entry is never touched.
 */

const tx = {
  $queryRaw: vi.fn(),
  order: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  commissionEntry: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  store: { findUnique: vi.fn() },
  country: { findUnique: vi.fn() },
  user: { findMany: vi.fn() },
  orderItem: { findMany: vi.fn() },
};

import { correctPeriodEntriesForOrder, correctionLog } from './commission-period-correction';

const DAY = { start: new Date('2026-12-10T00:00:00'), end: new Date('2026-12-11T00:00:00') };

const rule = (over: Record<string, unknown> = {}) => ({
  id: 'r1', storeId: 's1', appliesToRole: 'CONFIRMATION_AGENT', appliesToUserId: null, type: 'PER_ORDER', value: 500, metric: 'ORDER_DELIVERED',
  period: 'DAILY', tiers: null, minOrders: null, productId: null, currency: null, gateMinRate: null, ...over,
});
const entry = (over: Record<string, unknown> = {}) => ({
  id: 'e1', companyId: 'c1', orderId: null, userId: 'u1', role: 'CONFIRMATION_AGENT', ruleId: 'r1', amount: 11000, currencyCode: 'SYP', status: 'ACCRUED', payoutId: null,
  periodStart: DAY.start, periodEnd: DAY.end, counted: 22, tierLabel: null, rule: rule(), reversedBy: null, replacesEntryId: null, ...over,
});
/** N delivered orders left in the span, each worth 1,000 (the amount is not what a PER_ORDER rule reads). */
const delivered = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `o${i}`, totalAmount: 1000, deliveryFee: 0 }));

const run = (over: Record<string, unknown> = {}) =>
  correctPeriodEntriesForOrder(tx as never, { companyId: 'c1', orderId: 'ret', reason: 'مرتجع مستلم', ...over });
/** The entries the span holds: what the candidate read returns and what the locked re-read finds. */
const give = (...entries: Record<string, any>[]) => {
  stored = entries;
  tx.commissionEntry.findMany.mockResolvedValue(entries);
};

beforeEach(() => {
  vi.resetAllMocks();
  tx.order.findFirst.mockResolvedValue({ storeId: 's1', confirmedById: 'u1', moderatorId: null, deliveredAt: new Date('2026-12-10T15:00:00'), confirmedAt: new Date('2026-12-09T12:00:00'), items: [] });
  give(entry());
  // the row, read again under its lock (by id) · what replaced it, if anything (by replacesEntryId)
  tx.$queryRaw.mockResolvedValue([]);
  tx.commissionEntry.findUnique.mockImplementation(async ({ where }: { where: { id?: string; replacesEntryId?: string } }) =>
    where.id ? (stored.find((e) => e.id === where.id) ?? null) : (stored.find((e) => e.replacesEntryId === where.replacesEntryId) ?? null)
  );
  tx.commissionEntry.create.mockResolvedValue({});
  tx.store.findUnique.mockResolvedValue({ countryId: 'sy' });
  tx.country.findUnique.mockResolvedValue({ minorUnit: 0, currencyCode: 'SYP' });
  tx.user.findMany.mockResolvedValue([{ id: 'u1', commissionCurrency: null }]);
  tx.order.findMany.mockResolvedValue(delivered(21));
  tx.order.count.mockResolvedValue(21);
  tx.orderItem.findMany.mockResolvedValue([]);
});

let stored: Record<string, any>[] = [];
const written = () => tx.commissionEntry.create.mock.calls.map((c) => c[0].data);

describe('a returned order and the period entry that counted it', () => {
  it('22 orders × 500 = 11,000 → one comes back → 21 × 500 = 10,500: the 11,000 is reversed, a replacement for 10,500 takes its place', async () => {
    const r = await run();
    expect(r).toMatchObject({ reversed: 1, replaced: 1, kept: 0 });
    const [reversal, replacement] = written();
    expect(reversal).toMatchObject({ amount: -11000, status: 'REVERSED', reversalOfId: 'e1', ruleId: 'r1', userId: 'u1', currencyCode: 'SYP', periodStart: DAY.start, periodEnd: DAY.end });
    expect(replacement).toMatchObject({ amount: 10500, status: 'ACCRUED', replacesEntryId: 'e1', counted: 21, periodStart: DAY.start, periodEnd: DAY.end, orderId: null, currencyCode: 'SYP' });
    // the original is never modified — only rows are added
    expect(tx.commissionEntry.create).toHaveBeenCalledTimes(2);
  });

  it('the only order counted comes back → the whole entry is reversed and nothing replaces it', async () => {
    give(entry({ amount: 500, counted: 1 }));
    tx.order.findMany.mockResolvedValue([]);
    tx.order.count.mockResolvedValue(0);
    const r = await run();
    expect(r).toMatchObject({ reversed: 1, replaced: 0 });
    expect(written()).toHaveLength(1);
    expect(written()[0]).toMatchObject({ amount: -500, status: 'REVERSED', reversalOfId: 'e1' });
  });

  it('an entry already PAID — or attached to a payment — is not touched, and is counted as such', async () => {
    give(entry({ status: 'PAID' }), entry({ id: 'e2', payoutId: 'p1' }));
    const r = await run();
    expect(r.skipped).toEqual({ PAID_NOT_TOUCHED: 2 });
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
    expect(tx.order.findMany).not.toHaveBeenCalled();
  });

  it('an entry the order was not in is worth the same → left exactly as it is', async () => {
    tx.order.findMany.mockResolvedValue(delivered(22));
    const r = await run();
    expect(r).toMatchObject({ reversed: 0, replaced: 0, kept: 1 });
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('a rule the owner edited after the accrual re-prices nothing: the count is the same, so the entry stays as it was written', async () => {
    tx.order.findMany.mockResolvedValue(delivered(22));
    give(entry({ rule: rule({ value: 400 }) })); // 22 × 400 = 8,800 now, but 22 were counted and 22 still are
    const r = await run();
    expect(r).toMatchObject({ reversed: 0, kept: 1 });
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('an order that was never delivered (a refusal at the door) can only matter to a delivery-rate rule', async () => {
    tx.order.findFirst.mockResolvedValue({ storeId: 's1', confirmedById: 'u1', moderatorId: null, deliveredAt: null, confirmedAt: new Date('2026-12-09T12:00:00'), items: [] });
    await run();
    expect(tx.commissionEntry.findMany.mock.calls[0][0].where.rule.is.metric.in).toEqual(['DELIVERY_RATE']);
  });

  it('a return never RAISES an entry: the count fell but the rule now pays more (21 × 600 = 12,600 > 11,000) → left as it is, and said', async () => {
    give(entry({ rule: rule({ value: 600 }) }));
    const r = await run();
    expect(r.skipped).toEqual({ WORTH_MORE: 1 });
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('a second return corrects the replacement the same way (21 → 20: 10,500 → 10,000), each time naming the one it replaces', async () => {
    give(entry({ id: 'e1b', amount: 10500, counted: 21, replacesEntryId: 'e1' }));
    tx.order.findMany.mockResolvedValue(delivered(20));
    await run();
    const [reversal, replacement] = written();
    expect(reversal).toMatchObject({ amount: -10500, reversalOfId: 'e1b' });
    expect(replacement).toMatchObject({ amount: 10000, replacesEntryId: 'e1b', counted: 20 });
  });

  it('an entry the other press already reversed is NOT reversed again — its replacement is recounted under the lock instead (two returns at once)', async () => {
    // this press listed e1; by the time it holds the lock, the other return has reversed e1 and written e1b for 21 — this order's own return makes it 20
    const e1 = entry({ reversedBy: { id: 'e1r' } });
    const e1b = entry({ id: 'e1b', amount: 10500, counted: 21, replacesEntryId: 'e1' });
    tx.commissionEntry.findMany.mockResolvedValue([entry()]);
    stored = [e1, e1b];
    tx.order.findMany.mockResolvedValue(delivered(20));
    const r = await run();
    expect(r).toMatchObject({ reversed: 1, replaced: 1 });
    const [reversal, replacement] = written();
    expect(reversal).toMatchObject({ amount: -10500, reversalOfId: 'e1b' });
    expect(replacement).toMatchObject({ amount: 10000, replacesEntryId: 'e1b', counted: 20 });
  });

  it('an entry reversed by the other press with nothing replacing it (it was worth nothing) writes nothing', async () => {
    tx.commissionEntry.findMany.mockResolvedValue([entry()]);
    stored = [entry({ reversedBy: { id: 'e1r' } })];
    const r = await run();
    expect(r.reversed).toBe(0);
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('a payment that landed between the list and the lock is seen under the lock — the paid entry is not reversed', async () => {
    tx.commissionEntry.findMany.mockResolvedValue([entry()]);
    stored = [entry({ payoutId: 'p9', status: 'PAID' })];
    const r = await run();
    expect(r.skipped).toEqual({ PAID_NOT_TOUCHED: 1 });
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
  });

  it('every entry is locked FOR UPDATE before it is read again', async () => {
    await run();
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(String(tx.$queryRaw.mock.calls[0][0].join(' '))).toMatch(/FOR UPDATE/);
  });

  it('asks only for the metrics a return changes — a confirmed or sourced count, the prize and a supervisor share are not read', async () => {
    await run();
    const where = tx.commissionEntry.findMany.mock.calls[0][0].where;
    expect(where.rule.is.metric.in).toEqual(['ORDER_DELIVERED', 'DELIVERY_RATE', 'CROSS_SELL_UNITS', 'MULTI_UNIT_ORDERS', 'UPSELL_UNITS']);
    expect(where.rule.is.type).toEqual({ not: 'TEAM_PERCENT' });
    expect(where.sourceEntryId).toBeNull();
    expect(where.orderId).toBeNull();
    expect(where.reversedBy).toEqual({ is: null });
    expect(where.amount).toEqual({ gt: 0 });
  });

  it('finds the span by the day it was delivered, even when the caller has just cleared it from the order', async () => {
    tx.order.findFirst.mockResolvedValue({ storeId: 's1', confirmedById: 'u1', moderatorId: null, deliveredAt: null, confirmedAt: null, items: [] });
    await run({ deliveredAt: new Date('2026-12-10T15:00:00') });
    const where = tx.commissionEntry.findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([{ periodStart: { lte: new Date('2026-12-10T15:00:00') }, periodEnd: { gt: new Date('2026-12-10T15:00:00') } }]);
  });

  it('an order nobody confirmed, or with no date at all, reads nothing', async () => {
    tx.order.findFirst.mockResolvedValue({ storeId: 's1', confirmedById: null, moderatorId: null, deliveredAt: null, confirmedAt: null, items: [] });
    expect(await run()).toMatchObject({ reversed: 0, replaced: 0, kept: 0 });
    expect(tx.commissionEntry.findMany).not.toHaveBeenCalled();
  });

  it('a different currency now is a change the return does not make — skipped and said', async () => {
    give(entry({ currencyCode: 'USD' }));
    const r = await run();
    expect(r.skipped).toEqual({ CURRENCY_CHANGED: 1 });
    expect(tx.commissionEntry.create).not.toHaveBeenCalled();
  });
});

describe('the upseller is corrected too — she is often not the confirmer (review of #738, 13/12)', () => {
  // أب سيل pays the girl who RAISED a line (`raisedById`). Delivered with 3 pieces raised → 3 × 500 = 1,500 written; the order comes back with 1 of her 3 pieces in it → 2 × 500 = 1,000.
  const upsellRule = rule({ id: 'r-up', metric: 'UPSELL_UNITS', value: 500 });
  const upsellEntry = entry({ id: 'e-up', userId: 'up1', ruleId: 'r-up', amount: 1500, counted: 3, rule: upsellRule });

  it('the order\'s upseller (not its confirmer) is among the people whose period entries are corrected: 1,500 is reversed and 1,000 takes its place', async () => {
    tx.order.findFirst.mockResolvedValue({
      storeId: 's1', confirmedById: 'u1', moderatorId: null, deliveredAt: new Date('2026-12-10T15:00:00'), confirmedAt: new Date('2026-12-09T12:00:00'),
      items: [{ addedById: null, raisedById: 'up1' }],
    });
    // the ledger honours the person filter, as the database does: only the entries of the people asked for are returned
    tx.commissionEntry.findMany.mockImplementation(async ({ where }: { where: { userId: { in: string[] } } }) => [upsellEntry].filter((e) => where.userId.in.includes(e.userId)));
    stored = [upsellEntry];
    tx.user.findMany.mockResolvedValue([{ id: 'up1', commissionCurrency: null }]);
    tx.orderItem.findMany.mockResolvedValue([{ orderId: 'o1', quantity: 3, entryQuantity: 1, deliveredQty: null }]); // two pieces left in what was delivered
    tx.order.findMany.mockResolvedValue([{ id: 'o1', totalAmount: 5000, deliveryFee: 0 }]);
    const r = await run();
    expect(r).toMatchObject({ reversed: 1, replaced: 1 });
    const [reversal, replacement] = written();
    expect(reversal).toMatchObject({ userId: 'up1', amount: -1500, status: 'REVERSED', reversalOfId: 'e-up' });
    expect(replacement).toMatchObject({ userId: 'up1', amount: 1000, counted: 2, replacesEntryId: 'e-up' });
  });
});

describe('the migration', () => {
  const read = (f: string) => readFileSync(f, 'utf8');
  const dir = 'prisma/migrations/20261212140000_commission_entry_replaces';
  it('builds the new period index (replacements sit beside their reversed-by-a-negative-row originals) BEFORE the old one goes; adds only nullable/additive things; has a rollback', () => {
    const sql = read(`${dir}/migration.sql`);
    expect(sql.indexOf('"commission_entries_period_key_next"')).toBeLessThan(sql.indexOf('DROP INDEX IF EXISTS "commission_entries_period_key"'));
    expect(sql).toMatch(/AND "replaces_entry_id" IS NULL/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "replaces_entry_id" TEXT;/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS "commission_entries_replaces_entry_id_key"/);
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE|DELETE FROM|NOT NULL DEFAULT/i);
    expect(read(`${dir}/rollback.sql`)).toMatch(/DROP COLUMN IF EXISTS "replaces_entry_id"/);
  });
  it('the rollback runs as ONE transaction — a failed step (the unique index meeting a replacement) must not leave the column dropped (review of #736, 13/12)', () => {
    const sql = read(`${dir}/rollback.sql`).split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').trim();
    expect(sql.startsWith('BEGIN;')).toBe(true);
    expect(sql.endsWith('COMMIT;')).toBe(true);
    // every statement sits between them, and the column goes last
    expect(sql.indexOf('DROP COLUMN IF EXISTS "replaces_entry_id"')).toBeGreaterThan(sql.indexOf('CREATE UNIQUE INDEX'));
    expect(sql.match(/\bBEGIN;/g)).toHaveLength(1);
  });
});

describe('the correction is LOGGED, never thrown away (review of #736, 13/12)', () => {
  it('says what it did and what it left: a paid entry shows in the log as PAID_NOT_TOUCHED; a run that looked at nothing says nothing', () => {
    expect(correctionLog({ reversed: 0, replaced: 0, kept: 0, skipped: {} })).toBeNull();
    expect(correctionLog({ reversed: 1, replaced: 1, kept: 2, skipped: { PAID_NOT_TOUCHED: 1 } })).toEqual({ reversed: 1, replaced: 1, kept: 2, skipped: { PAID_NOT_TOUCHED: 1 } });
    expect(correctionLog({ reversed: 0, replaced: 0, kept: 0, skipped: { PAID_NOT_TOUCHED: 2 } })).not.toBeNull();
  });
  it('both doors keep the result and write it: the receipt in its audit row, the undo in its activity row', () => {
    const receipt = readFileSync('src/lib/return-receipt.ts', 'utf8');
    expect(receipt).toMatch(/periodCorrection\.value = await correctPeriodEntriesForOrder\(tx,/);
    expect(receipt).toMatch(/periodCorrection: periodLog/);
    const undo = readFileSync('src/lib/delivery-undo.ts', 'utf8');
    expect(undo).toMatch(/const periodCorrection = correctionLog\(await correctPeriodEntriesForOrder\(tx,/);
    expect(undo).toMatch(/\.\.\.\(periodCorrection \? \{ periodCorrection \} : \{\}\)/);
  });
});

describe('the sources', () => {
  const read = (f: string) => readFileSync(f, 'utf8');
  it('both doors that take a delivery back call it, inside their own transaction, after the order-level reversal', () => {
    for (const f of ['src/lib/return-receipt.ts', 'src/lib/delivery-undo.ts']) {
      const src = read(f);
      expect(src, f).toMatch(/correctPeriodEntriesForOrder\(tx,/);
      expect(src.indexOf('reverseForOrder('), f).toBeLessThan(src.indexOf('correctPeriodEntriesForOrder(tx,'));
    }
  });
  it('it writes only commission rows — no wallet, no order, no stock — and modifies none (create only)', () => {
    const src = read('src/lib/commission-period-correction.ts');
    expect(src).not.toMatch(/\.(update|updateMany|delete|deleteMany|upsert)\(/);
    expect(src).not.toMatch(/wallet|inventory|financialTransaction|recordMovement/i);
    expect(src).toMatch(/periodEarning\(/); // the arithmetic is the accrual's own, not a copy
  });
});
