import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «قيد عكسي» ON MONEY THAT HAS AN OWNER (F-27, A-074 — the owner's open decision D-20).
 *
 * The door is `PATCH /api/finance/wallets/:id/movements`. Four kinds of movement are the money of a row the reversal leaves as it was:
 * «استلمت منه» (MANUAL_COLLECTION), a statement's receipt (STATEMENT), a payslip (PAYSLIP), a commission payout (COMMISSION_PERIOD).
 *
 *  · Switch OFF (the default, and every unreadable value): the reversal is exactly what it was — the same one row, the same fields,
 *    and nothing of the owner is read or written. The only new thing is one read of the company's switch, made BEFORE the
 *    transaction (a read that fails is OFF and can never abort it); the reversal itself reads no setting.
 *  · Switch ON: those four are refused with 409 `REVERSAL_HAS_OWNER` and the sentence of the right way back, inside the reversal's
 *    transaction and before any row is written; every other movement (a hand row, a transfer, a partner's draw) is reversed as before.
 */

const { db, requireContext, requirePermission, logAudit, walletBalance, state } = vi.hoisted(() => ({
  db: { wallet: { findFirst: vi.fn() }, company: { findUnique: vi.fn() }, $transaction: vi.fn() },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
  walletBalance: vi.fn(),
  state: { tx: null as unknown },
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/wallets', async (orig) => ({
  ...(await orig<typeof import('@/lib/wallets')>()),
  walletBalance: (...a: unknown[]) => walletBalance(...a),
}));

import { PATCH } from './route';
import { reverseMovement } from '@/lib/wallets';
import { REVERSAL_HAS_OWNER_AR } from '@/lib/reversal-owner';

interface Row {
  id: string; companyId: string; walletId: string; direction: 'IN' | 'OUT'; amount: number; currencyCode: string; party: string;
  category: string; note: string; referenceType: string | null; referenceId: string | null; reversalOfId: string | null;
  reversalReason?: string | null; partnerId?: string | null; valueInStoreCurrency?: number | null; createdById: string; createdAt: Date;
}
type Where = Record<string, unknown>;

/** The owners, as rows of their own ledgers. The reversal must leave them exactly as they are, switch on or off. */
const OWNERS = () => ({
  orders: [
    { id: 'o1', orderNumber: 'JO-1001', settlementStatus: 'SETTLED' },
    { id: 'o2', orderNumber: 'JO-1002', settlementStatus: 'SETTLED' },
    { id: 'o3', orderNumber: 'JO-1003', settlementStatus: 'SETTLED' },
  ],
  statements: [{ id: 'st1', reference: 'ST-77', status: 'APPROVED', matchingClosedAt: new Date('2026-12-10T10:00:00Z') }],
  payslips: [{ id: 'ps1', periodStart: new Date('2026-11-01'), periodEnd: new Date('2026-11-30') }],
  commissionEntries: [{ id: 'ce1', payoutId: 'po1', status: 'PAID' }, { id: 'ce2', payoutId: 'po1', status: 'PAID' }],
});

function ledger(seed: Row[], settings: () => unknown) {
  const rows: Row[] = [...seed];
  const owners = OWNERS();
  let made = 0;
  const holds = (row: object, where: Where) =>
    Object.entries(where).every(([key, want]) => {
      const have = (row as Record<string, unknown>)[key];
      if (want && typeof want === 'object' && 'not' in want) return have !== (want as { not: unknown }).not;
      return have === want;
    });
  // The switch is read with `db`, before the transaction. The transaction's client has NO company table: a read of a setting inside
  // the reversal would throw here.
  db.company.findUnique.mockImplementation(async () => ({ settings: settings() }));
  const tx = {
    walletMovement: {
      findFirst: async ({ where }: { where: Where }) => rows.find((r) => holds(r, where)) ?? null,
      findUnique: async ({ where }: { where: Where }) => rows.find((r) => holds(r, where)) ?? null,
      findMany: async ({ where }: { where: Where }) =>
        rows.filter((r) => holds(r, where)).map((r) => {
          const reversedBy = rows.find((x) => x.reversalOfId === r.id);
          return { ...r, reversedBy: reversedBy ? { id: reversedBy.id } : null };
        }),
      create: async ({ data }: { data: Omit<Row, 'id' | 'createdAt'> }) => {
        made += 1;
        const row = { id: `rev-${made}`, createdAt: new Date(2026, 11, 17, 10, 0, made), ...data } as Row;
        rows.push(row);
        return row;
      },
    },
  };
  return { tx, rows, owners };
}

const W1 = '22222222-2222-4222-8222-222222222222';
const W2 = '33333333-3333-4333-8333-333333333333';
const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const base = { companyId: 'c1', walletId: W1, currencyCode: 'JOD', createdById: 'u1', reversalOfId: null, createdAt: new Date(2026, 11, 16, 9, 0) };

const COLLECTION: Row = { ...base, id: id(1), direction: 'IN', amount: 72, party: 'تحصيل يدوي — أرامكس', category: 'COURIER_SETTLEMENT', note: 'استلمت من المندوب', referenceType: 'MANUAL_COLLECTION', referenceId: 'o1' };
const RECEIPT: Row = { ...base, id: id(2), direction: 'IN', amount: 310.5, party: 'تحصيل شركة الشحن — ST-77', category: 'COURIER_SETTLEMENT', note: 'اعتماد كشف ST-77', referenceType: 'STATEMENT', referenceId: 'st1' };
const SALARY: Row = { ...base, id: id(3), direction: 'OUT', amount: 400, party: 'موظفة', category: 'EXPENSE', note: 'راتب 400 JOD', referenceType: 'PAYSLIP', referenceId: 'ps1' };
const PAYOUT: Row = { ...base, id: id(4), direction: 'OUT', amount: 25, party: 'موظفة', category: 'COMMISSION', note: 'صرف عمولة — 2 قيد', referenceType: 'COMMISSION_PERIOD', referenceId: 'po1' };
const HAND: Row = { ...base, id: id(5), direction: 'IN', amount: 10, party: 'زبون', category: 'ADJUSTMENT', note: 'تسوية يدوية', referenceType: null, referenceId: null };
const LEG_OUT: Row = { ...base, id: id(6), direction: 'OUT', amount: 50, party: 'تحويل إلى شام', category: 'TRANSFER_OUT', note: 'تحويل', referenceType: 'TRANSFER', referenceId: 't1' };
const LEG_IN: Row = { ...base, id: id(7), walletId: W2, direction: 'IN', amount: 50, party: 'تحويل من الصندوق', category: 'TRANSFER_IN', note: 'تحويل', referenceType: 'TRANSFER', referenceId: 't1' };
const DRAW: Row = { ...base, id: id(8), direction: 'OUT', amount: 30, party: 'شريك', category: 'PARTNER_DRAW', note: 'سحب', referenceType: 'PARTNER_DRAW', referenceId: 'p1', partnerId: 'p1', valueInStoreCurrency: 30 };

const OWNED: Array<[string, Row]> = [
  ['MANUAL_COLLECTION', COLLECTION],
  ['STATEMENT', RECEIPT],
  ['PAYSLIP', SALARY],
  ['COMMISSION_PERIOD', PAYOUT],
];
const REASON = 'سُجّلت بالغلط';
const ON = JSON.stringify({ reversalRefusesOwned: { enabled: true, enabledAt: '2026-12-17T06:00:00.000Z' } });

let L: ReturnType<typeof ledger>;
const open = (settings: () => unknown) => {
  L = ledger([COLLECTION, RECEIPT, SALARY, PAYOUT, HAND, LEG_OUT, LEG_IN, DRAW], settings);
  state.tx = L.tx;
};
const press = (movement: Row) =>
  PATCH(
    new Request('http://localhost/x', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ movementId: movement.id, reason: REASON }) }),
    { params: Promise.resolve({ id: movement.walletId }) }
  );
/** The one row today's door writes for a movement: the opposite of it, linked, with the reason — main's `reverseMovement`, field for field. */
const opposite = (m: Row) => ({
  companyId: m.companyId, walletId: m.walletId, direction: m.direction === 'IN' ? 'OUT' : 'IN', amount: m.amount, currencyCode: m.currencyCode,
  party: m.party, category: m.category, note: `عكس حركة: ${m.note}`, referenceType: m.referenceType, referenceId: m.referenceId,
  reversalOfId: m.id, reversalReason: REASON, createdById: 'u9',
});

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u9', name: 'أحمد' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue({});
  db.wallet.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) => ({ id: where.id, name: 'الصندوق', isActive: true, country: { minorUnit: 3 } }));
  db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(state.tx));
  walletBalance.mockResolvedValue({ balance: 0 });
});

describe('switch OFF — the default: the reversal is the one it always was', () => {
  it.each(OWNED)('%s: one opposite row, the same fields as main, and the owner untouched', async (_kind, movement) => {
    open(() => JSON.stringify({ perLineSettlement: { enabled: true, enabledAt: '2026-11-09T06:00:00.000Z' } }));
    const res = await press(movement);
    expect(res.status).toBe(201);
    const written = L.rows.filter((r) => r.reversalOfId);
    expect(written).toHaveLength(1);
    const { id: _id, createdAt: _at, ...fields } = written[0];
    void _id;
    void _at;
    expect(fields).toEqual(opposite(movement));
    expect(L.owners).toEqual(OWNERS());
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'WALLET_MOVEMENT_REVERSED' }));
    // The switch was asked once, with `db`, BEFORE the transaction opened.
    expect(db.company.findUnique).toHaveBeenCalledWith({ where: { id: 'c1' }, select: { settings: true } });
    expect(db.company.findUnique.mock.invocationCallOrder[0]).toBeLessThan(db.$transaction.mock.invocationCallOrder[0]);
  });

  it.each([
    ['no document at all', () => null],
    ['a broken document', () => '{not json'],
    ['a value that is not a plain yes', () => JSON.stringify({ reversalRefusesOwned: { enabled: 'true', enabledAt: '2026-12-17' } })],
    ['on with no date', () => JSON.stringify({ reversalRefusesOwned: { enabled: true } })],
  ])('fail-closed — %s reads OFF, and a hand collection is reversed as today', async (_why, settings) => {
    open(settings);
    const res = await press(COLLECTION);
    expect(res.status).toBe(201);
    expect(L.rows.filter((r) => r.reversalOfId)).toHaveLength(1);
  });

  it('fail-closed — a read that FAILS, before the transaction, is OFF: the transaction opens and the reversal is 201', async () => {
    open(() => ON);
    db.company.findUnique.mockRejectedValue(new Error('db down'));
    const res = await press(COLLECTION);
    expect(res.status).toBe(201);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(L.rows.filter((r) => r.reversalOfId)).toHaveLength(1);
  });
});

describe('switch ON — money that has an owner is refused, inside the transaction, before anything is written', () => {
  it.each(OWNED)('%s → 409 REVERSAL_HAS_OWNER with the sentence of the right way back; no row, no audit', async (kind, movement) => {
    open(() => ON);
    const res = await press(movement);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body).toMatchObject({ code: 'REVERSAL_HAS_OWNER', kind, error: REVERSAL_HAS_OWNER_AR[kind as keyof typeof REVERSAL_HAS_OWNER_AR] });
    expect(body.error).toMatch(/التراجع الصح/);
    expect(L.rows.filter((r) => r.reversalOfId)).toEqual([]);
    expect(logAudit).not.toHaveBeenCalled();
    expect(L.owners).toEqual(OWNERS());
  });

  it('a hand row is still reversed', async () => {
    open(() => ON);
    const res = await press(HAND);
    expect(res.status).toBe(201);
    const [row] = L.rows.filter((r) => r.reversalOfId);
    const { id: _id, createdAt: _at, ...fields } = row;
    void _id;
    void _at;
    expect(fields).toEqual(opposite(HAND));
  });

  it('a leg of a transfer is still reversed with its other leg', async () => {
    open(() => ON);
    const res = await press(LEG_OUT);
    expect(res.status).toBe(201);
    expect(L.rows.filter((r) => r.reversalOfId).map((r) => r.reversalOfId).sort()).toEqual([LEG_IN.id, LEG_OUT.id].sort());
  });

  it('a partner’s draw is still reversed (its key is held here)', async () => {
    open(() => ON);
    const res = await press(DRAW);
    expect(res.status).toBe(201);
    expect(L.rows.filter((r) => r.reversalOfId)).toEqual([expect.objectContaining({ reversalOfId: DRAW.id, partnerId: 'p1', direction: 'IN' })]);
  });

  it('a movement already reversed says so — not that it has an owner', async () => {
    open(() => ON);
    L.rows.push({ ...COLLECTION, id: id(9), direction: 'OUT', reversalOfId: COLLECTION.id, reversalReason: 'قبل' });
    const res = await press(COLLECTION);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBeUndefined();
    expect(body.error).toMatch(/already reversed/);
  });
});

describe('reverseMovement itself — every other caller never passes the switch', () => {
  it.each(OWNED)('%s: with no `refuseOwned` (the statement’s hand rows, the expense cancel, the transfers door) it is reversed as before', async (_kind, movement) => {
    open(() => ON);
    await reverseMovement(state.tx as never, { companyId: 'c1', walletId: movement.walletId, movementId: movement.id, reason: REASON, createdById: 'u9' });
    expect(L.rows.filter((r) => r.reversalOfId)).toHaveLength(1);
    expect(db.company.findUnique).not.toHaveBeenCalled();
  });

  it.each(OWNED)('%s: with `refuseOwned` it is refused and nothing is written', async (kind, movement) => {
    open(() => ON);
    await expect(
      reverseMovement(state.tx as never, { companyId: 'c1', walletId: movement.walletId, movementId: movement.id, reason: REASON, createdById: 'u9', refuseOwned: true })
    ).rejects.toMatchObject({ code: 'REVERSAL_HAS_OWNER', kind });
    expect(L.rows.filter((r) => r.reversalOfId)).toEqual([]);
  });
});
