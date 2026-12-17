import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * WHAT A MOVEMENT BELONGS TO — the read the «قيد عكسي» dialog asks before the press (F-27, A-074).
 *
 * `GET /api/finance/wallets/:id/movements/owner?movementId=…` answers, for the four kinds of money whose owner the reversal leaves as
 * it was, the owner's real kind and numbers (order NUMBERS, the statement's reference, the period, the count of entries) in a warning,
 * and the right way back; for every other movement, nothing. With the company switch ON it also says the reversal will be refused.
 * Gated like the movements list it sits under: the cash box's view key, the wallet of the current store, a movement of that wallet.
 */

const { db, requireContext, requirePermission, state } = vi.hoisted(() => {
  const state = {
    settings: null as string | null,
    movements: [] as Array<Record<string, unknown>>,
    activities: [] as Array<{ companyId: string; orderId: string; action: string; metadata: string; createdAt: Date }>,
    orders: [] as Array<{ id: string; companyId: string; orderNumber: string }>,
    audits: [] as Array<{ companyId: string; entity: string; entityId: string; action: string; newData: string | null }>,
  };
  const db = {
    wallet: { findFirst: vi.fn() },
    company: { findUnique: vi.fn(async () => ({ settings: state.settings })) },
    walletMovement: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; companyId: string; walletId: string; reversalOfId?: null } }) =>
        state.movements.find(
          (m) =>
            m.id === where.id && m.companyId === where.companyId && m.walletId === where.walletId &&
            (!('reversalOfId' in where) || (m.reversalOfId ?? null) === where.reversalOfId)
        ) ?? null
      ),
    },
    orderActivity: {
      findMany: vi.fn(async ({ where }: { where: { companyId: string; action: string; metadata: { contains: string }; createdAt: { gte: Date; lte: Date } } }) =>
        state.activities.filter(
          (a) =>
            a.companyId === where.companyId &&
            a.action === where.action &&
            a.metadata.includes(where.metadata.contains) &&
            a.createdAt >= where.createdAt.gte &&
            a.createdAt <= where.createdAt.lte
        )
      ),
    },
    auditLog: {
      findFirst: vi.fn(async ({ where }: { where: { companyId: string; entity: string; entityId: string; action: string } }) =>
        state.audits.find((a) => a.companyId === where.companyId && a.entity === where.entity && a.entityId === where.entityId && a.action === where.action) ?? null
      ),
    },
    order: {
      findFirst: vi.fn(async ({ where }: { where: { companyId: string; id: string } }) =>
        state.orders.find((o) => o.companyId === where.companyId && o.id === where.id) ?? null
      ),
      findMany: vi.fn(async ({ where }: { where: { companyId: string; id: { in: string[] } } }) =>
        state.orders.filter((o) => o.companyId === where.companyId && where.id.in.includes(o.id)).sort((a, b) => a.orderNumber.localeCompare(b.orderNumber))
      ),
    },
    courierStatement: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; companyId: string } }) =>
        where.id === 'st1' && where.companyId === 'c1' ? { reference: 'ST-77', matchingClosedAt: new Date('2026-12-10') } : null
      ),
    },
    payslip: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; companyId: string } }) =>
        where.id === 'ps1' && where.companyId === 'c1' ? { periodStart: new Date('2026-11-01T00:00:00Z'), periodEnd: new Date('2026-11-30T00:00:00Z') } : null
      ),
    },
    commissionEntry: {
      count: vi.fn(async ({ where }: { where: { companyId: string; payoutId: string; status: string } }) =>
        where.companyId === 'c1' && where.payoutId === 'po1' && where.status === 'PAID' ? 2 : 0
      ),
    },
  };
  return { db, requireContext: vi.fn(), requirePermission: vi.fn(), state };
});
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));

import { GET } from './route';
import { OWNER_FIX_AR, REVERSAL_HAS_OWNER_AR } from '@/lib/reversal-owner';

const W1 = '22222222-2222-4222-8222-222222222222';
const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const AT = new Date('2026-12-16T09:00:00Z');
const move = (n: number, referenceType: string | null, referenceId: string | null) => ({ id: id(n), companyId: 'c1', walletId: W1, referenceType, referenceId, createdAt: AT });

const ask = (movementId: string, wallet = W1) =>
  GET(new Request(`http://localhost/api/finance/wallets/${wallet}/movements/owner?movementId=${movementId}`), { params: Promise.resolve({ id: wallet }) });

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u9' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue({});
  db.wallet.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) => (where.id === W1 ? { id: W1 } : null));
  state.settings = null;
  state.movements = [
    move(1, 'MANUAL_COLLECTION', 'o1'),
    move(2, 'STATEMENT', 'st1'),
    move(3, 'PAYSLIP', 'ps1'),
    move(4, 'COMMISSION_PERIOD', 'po1'),
    move(5, null, null),
    move(6, 'EXPENSE', 'e1'),
    move(7, 'TRANSFER', 't1'),
    move(8, 'PARTNER_DRAW', 'p1'),
  ];
  // «استلمت منه» of three orders: one activity per order, naming the movement — and one of ANOTHER handover that must not be counted.
  const mark = (orderId: string, movementId: string, createdAt = AT) => ({
    companyId: 'c1', orderId, action: 'MANUAL_COLLECTION', metadata: JSON.stringify({ wallet: 'الصندوق', movementId }), createdAt,
  });
  state.activities = [mark('o1', id(1)), mark('o2', id(1)), mark('o3', id(1)), mark('o4', 'another-movement')];
  state.orders = ['o1', 'o2', 'o3', 'o4'].map((o, i) => ({ id: o, companyId: 'c1', orderNumber: `JO-100${i + 1}` }));
  // The press's own audit row lists the handover's numbers (`ops/tracking/collect`); another movement's row must not be read.
  state.audits = [
    { companyId: 'c1', entity: 'WalletMovement', entityId: id(1), action: 'MANUAL_COLLECTION', newData: JSON.stringify({ orders: ['JO-1003', 'JO-1001', 'JO-1002'], amount: 72 }) },
    { companyId: 'c1', entity: 'WalletMovement', entityId: 'another-movement', action: 'MANUAL_COLLECTION', newData: JSON.stringify({ orders: ['JO-1004'] }) },
  ];
});

describe('the owner of each kind, in its own numbers', () => {
  it('a hand collection names its orders — every order of the handover, not only the first one the movement names', async () => {
    const body = await (await ask(id(1))).json();
    expect(body.owner.kind).toBe('MANUAL_COLLECTION');
    expect(body.owner.warningAr).toContain('3 طلبات (#JO-1001 · #JO-1002 · #JO-1003)');
    expect(body.owner.warningAr).toContain('الطلبات بتضل «مسوّاة»');
    expect(body.owner.warningAr).not.toContain('JO-1004');
    expect(body.owner.fixAr).toBe(OWNER_FIX_AR.MANUAL_COLLECTION);
    expect(body.refusedAr).toBeNull();
  });

  it('the handover is read from the press’s own audit row first — one indexed read, no sweep of the activities', async () => {
    const body = await (await ask(id(1))).json();
    expect(body.owner.warningAr).toContain('3 طلبات (#JO-1001 · #JO-1002 · #JO-1003)');
    expect(db.auditLog.findFirst.mock.calls[0][0].where).toEqual({ companyId: 'c1', entity: 'WalletMovement', entityId: id(1), action: 'MANUAL_COLLECTION' });
    expect(db.orderActivity.findMany).not.toHaveBeenCalled();
  });

  it('with no audit row (an audit write never fails a press), only the first order is named, «and maybe others» — no sweep of the activities', async () => {
    state.audits = [];
    const body = await (await ask(id(1))).json();
    expect(body.owner.warningAr).toContain('للطلب #JO-1001 (وممكن غيره بنفس التحصيل)');
    expect(body.owner.warningAr).not.toContain('3 طلبات');
    expect(db.orderActivity.findMany).not.toHaveBeenCalled();
  });

  it('an audit row that does not list the orders as numbers is read as missing', async () => {
    state.audits = [{ companyId: 'c1', entity: 'WalletMovement', entityId: id(1), action: 'MANUAL_COLLECTION', newData: '{broken' }];
    const body = await (await ask(id(1))).json();
    expect(body.owner.warningAr).toContain('(وممكن غيره بنفس التحصيل)');
    expect(db.orderActivity.findMany).not.toHaveBeenCalled();
  });

  it('a statement receipt names the statement, and its settled orders once its matching is closed', async () => {
    const body = await (await ask(id(2))).json();
    expect(body.owner.warningAr).toContain('إيصال الكشف «ST-77»');
    expect(body.owner.warningAr).toContain('الكشف بيضل «معتمد» وطلباته بتضل «مسوّاة»');
    expect(body.owner.fixAr).toContain('كشف تسوية');
  });

  it('a payslip names its period', async () => {
    const body = await (await ask(id(3))).json();
    expect(body.owner.warningAr).toContain('راتب الفترة 2026-11-01 – 2026-11-30');
    expect(body.owner.warningAr).toContain('القسيمة بتضل «مدفوعة»');
  });

  it('a commission payout counts its entries', async () => {
    const body = await (await ask(id(4))).json();
    expect(body.owner.warningAr).toContain('صرف عمولة (2 قيد)');
    expect(body.owner.warningAr).toContain('القيود بتضل «مصروفة»');
  });

  it.each([
    ['a hand row', 5],
    ['an expense (its reversal cancels it)', 6],
    ['a transfer leg (its reversal carries the other leg)', 7],
    ['a partner’s draw (the pair counts as nothing)', 8],
  ])('NEGATIVE: %s has no owner the reversal leaves behind — nothing is said, and no owner is read', async (_what, n) => {
    state.settings = JSON.stringify({ reversalRefusesOwned: { enabled: true, enabledAt: '2026-12-17T06:00:00.000Z' } });
    expect(await (await ask(id(n))).json()).toEqual({ owner: null, refusedAr: null });
    for (const t of [db.auditLog.findFirst, db.orderActivity.findMany, db.courierStatement.findFirst, db.payslip.findFirst, db.commissionEntry.count, db.company.findUnique]) {
      expect(t).not.toHaveBeenCalled();
    }
  });
});

describe('the switch', () => {
  it('ON: the answer says the reversal will be refused, with the refusal the door gives', async () => {
    state.settings = JSON.stringify({ reversalRefusesOwned: { enabled: true, enabledAt: '2026-12-17T06:00:00.000Z' } });
    const body = await (await ask(id(1))).json();
    expect(body.refusedAr).toBe(REVERSAL_HAS_OWNER_AR.MANUAL_COLLECTION);
  });

  it('fail-closed: an unreadable switch is OFF', async () => {
    db.company.findUnique.mockRejectedValueOnce(new Error('db down'));
    expect((await (await ask(id(2))).json()).refusedAr).toBeNull();
  });
});

describe('who may ask, and about what', () => {
  it('asks the cash box’s view key — the key of the movements list', async () => {
    await ask(id(1));
    expect(requirePermission).toHaveBeenCalledWith('finance.cashbox_view');
  });

  it('NEGATIVE: whoever lacks the key is told nothing', async () => {
    requirePermission.mockRejectedValueOnce(Object.assign(new Error('FORBIDDEN'), { status: 403 }));
    const res = await ask(id(1));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(db.walletMovement.findFirst).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a wallet of another store, or a movement of another wallet, is not found', async () => {
    expect((await ask(id(1), '99999999-9999-4999-8999-999999999999')).status).toBe(404);
    state.movements[0] = { ...state.movements[0], walletId: 'another' };
    expect((await ask(id(1))).status).toBe(404);
    expect((await ask('not-a-uuid')).status).toBe(404);
  });

  it('the wallet is looked up inside the current store, and the movement inside that wallet and company', async () => {
    await ask(id(1));
    expect(db.wallet.findFirst.mock.calls[0][0].where).toEqual({ id: W1, companyId: 'c1', storeId: 's1' });
    expect(db.walletMovement.findFirst.mock.calls[0][0].where).toEqual({ id: id(1), companyId: 'c1', walletId: W1, reversalOfId: null });
  });

  it('NEGATIVE: a reversing entry has no owner to warn about — it is never reversed', async () => {
    state.movements.push({ ...move(9, 'MANUAL_COLLECTION', 'o1'), reversalOfId: id(1) });
    expect((await ask(id(9))).status).toBe(404);
  });

  it('carries no customer: only order numbers, a reference, a period and a count', async () => {
    for (const n of [1, 2, 3, 4]) {
      const text = JSON.stringify(await (await ask(id(n))).json());
      expect(text).not.toMatch(/phone|address|customer|هاتف|عنوان/i);
    }
  });
});
