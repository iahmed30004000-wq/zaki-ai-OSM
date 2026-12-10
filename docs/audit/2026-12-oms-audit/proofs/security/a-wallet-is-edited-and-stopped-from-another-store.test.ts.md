# a-wallet-is-edited-and-stopped-from-another-store.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-125** — A wallet of another store is renamed, switched off, deleted (while nothing has passed through it) and given an opening count by its id

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * security-02 (known: RV332) — A WALLET IS RENAMED, STOPPED OR DELETED FROM ANOTHER STORE, BY ITS ID.
 *
 * `PATCH` and `DELETE /api/finance/wallets/[id]` read the person's context (`requireContext`) and then look the wallet
 * up by `{ id, companyId }` — the store she stands in is never part of the question
 * (src/app/api/finance/wallets/[id]/route.ts:102 and :177). The neighbouring doors of the same wallet do ask:
 * `wallets/[id]/movements` (`inStore`) and the daily closing («Closing a wallet is closing a store's till — not one
 * next door's», finance/closing/route.ts:105-107).
 *
 * The person below stands in the Jordanian store. Fake values only.
 */

type Row = Record<string, unknown>;

function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, want]) => {
    if (key === 'OR') return (want as Row[]).some((w) => matches(row, w));
    if (key === 'AND') return ([] as Row[]).concat(want as Row[] | Row).every((w) => matches(row, w));
    if (key === 'NOT') return !matches(row, want as Row);
    const have = row[key];
    if (want !== null && typeof want === 'object') {
      const w = want as Row;
      if ('in' in w) return (w.in as unknown[]).includes(have);
      if ('not' in w) return have !== w.not;
      return true;
    }
    return have === want;
  });
}

const { db, seed } = vi.hoisted(() => {
  const zero = () => ({ count: vi.fn(async () => 0) });
  return {
    seed: { wallets: [] as Record<string, unknown>[] },
    db: {
      wallet: { findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() },
      walletMovement: zero(),
      dailyClosing: zero(),
      statementReceipt: zero(),
      walletTransfer: zero(),
      expense: zero(),
      payslip: zero(),
      commissionPayout: zero(),
      walletOpeningCount: zero(),
    } as Record<string, any>,
  };
});

const HER = { id: 'u-jo', name: 'محاسبة الأردن', role: 'CUSTOM', status: 'ACTIVE', companyId: 'c1' };

vi.mock('@/lib/db', () => ({ db, default: db }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/storage', () => ({ storedFileExists: vi.fn(async () => false) }));
vi.mock('@/lib/geo-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/geo-context')>()),
  requireContext: async () => ({
    user: HER,
    companyId: 'c1',
    storeId: 'store-jo',
    countryId: 'country-jo',
    country: { code: 'JO', minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' },
  }),
}));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  requirePermission: async () => HER,
  can: () => true,
}));

import { DELETE, PATCH } from '@/app/api/finance/wallets/[id]/route';

beforeEach(() => {
  vi.clearAllMocks();
  seed.wallets = [
    { id: 'w-jo', companyId: 'c1', storeId: 'store-jo', countryId: 'country-jo', name: 'صندوق عمّان', isActive: true, openingBalance: 0, imageKey: null, iconKey: null, colorKey: null },
    { id: 'w-sy', companyId: 'c1', storeId: 'store-sy', countryId: 'country-sy', name: 'صندوق دمشق', isActive: true, openingBalance: 0, imageKey: null, iconKey: null, colorKey: null },
  ];
  db.wallet.findFirst.mockImplementation(async (a: { where?: Row }) => seed.wallets.find((w) => matches(w, a?.where)) ?? null);
  db.wallet.update.mockImplementation(async (a: { where: { id: string }; data: Row }) => {
    const w = seed.wallets.find((x) => x.id === a.where.id)!;
    Object.assign(w, a.data);
    return w;
  });
  db.wallet.delete.mockImplementation(async (a: { where: { id: string } }) => {
    seed.wallets = seed.wallets.filter((x) => x.id !== a.where.id);
    return {};
  });
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const patch = (id: string, body: unknown) =>
  PATCH(new Request(`http://x/api/finance/wallets/${id}`, { method: 'PATCH', body: JSON.stringify(body) }), params(id));

describe('standing in the Jordanian store, with «إدارة المحافظ»', () => {
  it('the Syrian store’s wallet is not found for a stop — and stays active', async () => {
    const res = await patch('w-sy', { isActive: false });
    expect(res.status).toBe(404);
    expect(seed.wallets.find((w) => w.id === 'w-sy')?.isActive).toBe(true);
  });

  it('the Syrian store’s wallet is not found for a rename', async () => {
    const res = await patch('w-sy', { name: 'اسم تجريبي' });
    expect(res.status).toBe(404);
    expect(seed.wallets.find((w) => w.id === 'w-sy')?.name).toBe('صندوق دمشق');
  });

  it('the Syrian store’s wallet is not found for a delete — and is still there', async () => {
    const res = await DELETE(new Request('http://x/api/finance/wallets/w-sy', { method: 'DELETE' }), params('w-sy'));
    expect(res.status).toBe(404);
    expect(seed.wallets.some((w) => w.id === 'w-sy')).toBe(true);
  });
});

describe('the control: her own store’s wallet', () => {
  it('is stopped as before', async () => {
    const res = await patch('w-jo', { isActive: false });
    expect(res.status).toBe(200);
    expect(seed.wallets.find((w) => w.id === 'w-jo')?.isActive).toBe(false);
  });
});
```
