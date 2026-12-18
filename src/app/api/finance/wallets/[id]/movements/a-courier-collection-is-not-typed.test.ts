import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOVEMENT_CATEGORIES } from '@/lib/wallets';
import { handCategoriesFor } from '@/lib/hand-movement-rules';

/**
 * THE HAND DOOR — «حركة جديدة».
 *
 * 27/10: a courier collection (1543.9) was typed here, as an «مصروف» coming IN. 28/10: its statement was
 * approved and wrote the same 1543.9 a second time. The door now refuses a courier collection, a transfer and
 * a direction a category cannot honestly have — and still takes every pair a person genuinely writes down.
 *
 * Driven through the real POST, with the wallet module's `recordMovement` as the only thing mocked: a refusal
 * is proved by the money NOT being written.
 */

const { db, requireContext, requirePermission, logAudit, recordMovement, walletBalance } = vi.hoisted(() => ({
  // A-078: the door holds the wallet row and looks for the press's twin first (`press-twin.ts`) — none here; the transaction hands the same `db` on.
  db: {
    wallet: { findFirst: vi.fn() },
    walletMovement: { findFirst: vi.fn(async () => null) },
    $queryRaw: vi.fn(async () => []),
    $transaction: undefined as unknown as (fn: (tx: unknown) => unknown) => unknown,
  },
  requireContext: vi.fn(),
  requirePermission: vi.fn(),
  logAudit: vi.fn(),
  recordMovement: vi.fn(),
  walletBalance: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/wallets', async (orig) => ({
  ...(await orig<typeof import('@/lib/wallets')>()),
  recordMovement: (...a: unknown[]) => recordMovement(...a),
  walletBalance: (...a: unknown[]) => walletBalance(...a),
}));

import { POST } from './route';

const WALLET = '22222222-2222-4222-8222-222222222222';
const params = { params: Promise.resolve({ id: WALLET }) };
const post = (b: unknown) =>
  POST(
    new Request('http://localhost/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }),
    params
  );
const entry = (category: string, direction: string) => ({
  direction, category, amount: 1543.9, party: 'الباشا 27-10-2026', note: 'Qabas',
});

function arm() {
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue({});
  db.wallet.findFirst.mockResolvedValue({ id: WALLET, name: 'شام كاش دولار', isActive: true, country: { minorUnit: 2 } });
  recordMovement.mockResolvedValue({ id: 'm1' });
  walletBalance.mockResolvedValue({ balance: 0 });
}

beforeEach(() => {
  db.$transaction = async (fn: (tx: unknown) => unknown) => fn(db);
  vi.clearAllMocks();
  arm();
});

describe('what is refused', () => {
  it('a courier collection, in either direction', async () => {
    for (const direction of ['IN', 'OUT']) {
      const res = await post(entry('COURIER_SETTLEMENT', direction));
      const body = await res.json();
      expect(res.status).toBe(409);
      expect(body.code).toBe('COURIER_NOT_BY_HAND');
      expect(body.error).toContain('ما بينكتب باليد');
    }
    expect(recordMovement).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });

  /*
   * OLD → NEW (29/10, P19a). These two tests said «an expense coming IN» and «a commission coming IN» were refused
   * for their DIRECTION. «مصروف» and «عمولة» each have a ledger of their own (the expense list; the commission
   * entries), so a row typed here sits outside it whichever way it runs: both directions are refused now, with the
   * door to use. The status (409) is unchanged; the reason and the code changed.
   */
  it('an «مصروف» typed by hand — coming IN (the 27/10 row) or going OUT (it never reached profit)', async () => {
    for (const direction of ['IN', 'OUT']) {
      const res = await post(entry('EXPENSE', direction));
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.code).toBe('EXPENSE_NOT_BY_HAND');
      expect(body.error).toContain('سجّل مصروفاً');
    }
    expect(recordMovement).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('a commission typed by hand — it would leave the entries owed, and «صرف» could pay them again', async () => {
    for (const direction of ['IN', 'OUT']) {
      const res = await post(entry('COMMISSION', direction));
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.code).toBe('COMMISSION_NOT_BY_HAND');
      expect(body.error).toContain('صرف');
    }
    expect(recordMovement).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('a transfer, in either direction, in either category', async () => {
    for (const category of ['TRANSFER_IN', 'TRANSFER_OUT']) {
      for (const direction of ['IN', 'OUT']) {
        const res = await post(entry(category, direction));
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe('TRANSFER_NOT_BY_HAND');
      }
    }
    expect(recordMovement).not.toHaveBeenCalled();
  });

  /*
   * 13/11 — «سحب شريك». A partner's draw has a ledger of its own (the partners' statement) and a door that names the partner and
   * asks the partners' key. Typed here — by anyone who holds only the cash box — it would sit in the wallet with no partner and be
   * counted by nobody, so it is refused in BOTH directions and the sentence names the door.
   */
  it('a partner’s draw typed by hand — in either direction, even from somebody who holds every key', async () => {
    for (const direction of ['IN', 'OUT']) {
      const res = await post(entry('PARTNER_DRAW', direction));
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.code).toBe('PARTNER_DRAW_NOT_BY_HAND');
      expect(body.error).toContain('سحب شريك');
    }
    expect(recordMovement).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });
});

describe('what is still taken', () => {
  const ACCEPTED: [string, 'IN' | 'OUT'][] = [
    ['ADJUSTMENT', 'IN'], ['ADJUSTMENT', 'OUT'], ['OTHER', 'IN'], ['OTHER', 'OUT'],
  ];

  it.each(ACCEPTED)('%s %s is written', async (category, direction) => {
    const res = await post(entry(category, direction));
    expect(res.status).toBe(201);
    expect(recordMovement).toHaveBeenCalledTimes(1);
    expect(recordMovement.mock.calls[0][1]).toMatchObject({ category, direction, walletId: WALLET });
    expect(logAudit).toHaveBeenCalledTimes(1);
  });

  it('and the dialog offers nothing the door would refuse', async () => {
    for (const direction of ['IN', 'OUT'] as const) {
      for (const category of handCategoriesFor(direction)) {
        vi.clearAllMocks();
        arm();
        expect((await post(entry(category, direction))).status, `${category} ${direction}`).toBe(201);
      }
    }
  });

  it('and every category the schema knows is accounted for above', () => {
    expect([...MOVEMENT_CATEGORIES].sort()).toEqual(
      ['ADJUSTMENT', 'COMMISSION', 'COURIER_SETTLEMENT', 'EXPENSE', 'OTHER', 'PARTNER_DRAW', 'TRANSFER_IN', 'TRANSFER_OUT']
    );
  });
});
