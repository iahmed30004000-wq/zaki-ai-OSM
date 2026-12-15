import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * S31 — THE PARTNERS' DRAWS LIVE IN THE ERP FOR AN ON COUNTRY, SO THE WALLET'S REVERSAL DOOR DOES NOT TAKE ONE BACK.
 *
 * `PATCH /api/finance/wallets/:id/movements` for a movement whose kind is PARTNER_DRAW answers 409 MOVED_TO_ERP while the wallet's country is ON — with the reversal writer never called. Every other
 * reversal (an expense, a plain movement) is today's, and so is a draw in an OFF or SHADOW country (the older tests of this door pin those).
 */
type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const settings = new Map<string, string>();
  const movements: Row[] = [];
  const tx = { sentinel: 'tx' };
  const db = {
    systemSetting: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => (settings.has(where.key) ? { value: settings.get(where.key) } : null)) },
    wallet: { findFirst: vi.fn(async () => ({ id: 'w1', name: 'الصندوق', isActive: true, countryId: 'k1', country: { minorUnit: 2, timezone: 'Asia/Amman' } })) },
    walletMovement: { findFirst: vi.fn(async ({ where }: { where: Row }) => movements.find((m) => m.id === where.id && m.walletId === where.walletId) ?? null) },
    $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  return { settings, movements, db, reverseMovement: vi.fn(), logAudit: vi.fn(), site: { value: null as string | null } };
});
vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { id: 'k1' } }) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/authorization', () => ({ can: () => true, requirePermission: async () => undefined }));
vi.mock('@/lib/integration-settings', () => ({ getSiteSetting: async () => h.site.value }));
vi.mock('@/lib/wallets', async (orig) => ({
  ...(await orig<typeof import('@/lib/wallets')>()),
  reverseMovement: (...a: unknown[]) => h.reverseMovement(...a),
  walletBalance: async () => ({ balance: 0 }),
  expenseVoidWasAnnounced: async () => false,
}));

import { PATCH } from './route';

const DRAW = '33333333-3333-4333-8333-333333333333';
const PLAIN = '44444444-4444-4444-8444-444444444444';
const params = { params: Promise.resolve({ id: 'w1' }) };
const reverse = (movementId: string) =>
  PATCH(new Request('http://localhost/x', { method: 'PATCH', body: JSON.stringify({ movementId, reason: 'سُجِّل المبلغ مرتين' }) }), params);

beforeEach(() => {
  vi.clearAllMocks();
  h.settings.clear();
  h.site.value = null;
  h.movements.length = 0;
  h.movements.push({ id: DRAW, walletId: 'w1', category: 'PARTNER_DRAW' }, { id: PLAIN, walletId: 'w1', category: 'OTHER' });
  h.reverseMovement.mockResolvedValue({ id: 'rev1', referenceType: null, referenceId: null });
});

describe('a country whose money mode is ON', () => {
  beforeEach(() => h.settings.set('erp.money.mode:k1', '{"mode":"ON"}'));

  it('a partner draw is refused with MOVED_TO_ERP (and the link when one is saved); nothing is reversed', async () => {
    h.site.value = 'https://erp.example.com';
    const res = await reverse(DRAW);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'MOVED_TO_ERP', movedToErp: { link: 'https://erp.example.com', banner: 'انتقلت للإدارة العامة' } });
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.reverseMovement).not.toHaveBeenCalled();
    expect(h.logAudit).not.toHaveBeenCalled();
  });

  it('any other movement is still taken back as today', async () => {
    const res = await reverse(PLAIN);
    expect(res.status).toBe(201);
    expect(h.reverseMovement).toHaveBeenCalledTimes(1);
  });
});

for (const mode of [null, '{"mode":"OFF"}', '{"mode":"SHADOW"}', 'not json']) {
  describe(`mode ${mode ?? 'not saved'}`, () => {
    it('a partner draw is taken back as today, and the movement’s kind is not even read', async () => {
      if (mode) h.settings.set('erp.money.mode:k1', mode);
      const res = await reverse(DRAW);
      expect(res.status).toBe(201);
      expect(h.reverseMovement).toHaveBeenCalledTimes(1);
      expect(h.db.walletMovement.findFirst).not.toHaveBeenCalled();
    });
  });
}
