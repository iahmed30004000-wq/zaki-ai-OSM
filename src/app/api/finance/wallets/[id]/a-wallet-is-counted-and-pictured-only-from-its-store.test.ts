import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-12 · A-125 — THE OPENING COUNT AND THE PICTURE OF A WALLET, ONLY FROM ITS OWN STORE; A WALLET OF NO STORE ONLY FOR
 * WHOEVER ENTERS EVERY STORE.
 *
 * D-07 أ — the safest option, built under the owner's standing order of 15/12 to answer open questions with the safest option and continue: editing, stopping, deleting, the look and
 * the opening count of a wallet are the store's own work; reading, picking a wallet for a transfer and commission payouts
 * stay company-wide (RV156, other doors). A wallet of no store could be any store's, so it is reachable only by somebody
 * who enters every store (`seesAllCountries`) — the same rule as the landing chats (`store-filter.ts ›
 * inStoreOrSharedForAll`).
 *
 * The audit's proof `a-wallet-is-edited-and-stopped-from-another-store.test.ts` covers the rename, the stop and the delete
 * of another store's wallet; this file adds the opening count and the picture, and the storeless wallet on all four
 * doors for both kinds of person. The real doors run; the database, the context, the storage and the count's writer are
 * replaced. Fake values only.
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

const { db, seed, who, recordOpeningCount, saveProductImage } = vi.hoisted(() => {
  const zero = () => ({ count: vi.fn(async () => 0) });
  return {
    seed: { wallets: [] as Record<string, unknown>[] },
    who: { seesAll: false },
    recordOpeningCount: vi.fn(),
    saveProductImage: vi.fn(),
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
      $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn({})),
    } as Record<string, any>,
  };
});

const HER = { id: 'u-jo', name: 'محاسبة', role: 'CUSTOM', status: 'ACTIVE', companyId: 'c1' };

vi.mock('@/lib/db', () => ({ db, default: db }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: () => ({ allowed: true, remaining: 19, retryAfterSec: 0 }) }));
vi.mock('@/lib/storage', async (orig) => ({
  ...(await orig<typeof import('@/lib/storage')>()),
  storedFileExists: vi.fn(async () => false),
  saveProductImage: (...a: unknown[]) => saveProductImage(...a),
}));
vi.mock('@/lib/wallet-opening-count', async (orig) => ({
  ...(await orig<typeof import('@/lib/wallet-opening-count')>()),
  recordOpeningCount: (...a: unknown[]) => recordOpeningCount(...a),
}));
// She stands in the Jordanian store either way; what changes is whether she enters every store.
vi.mock('@/lib/geo-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/geo-context')>()),
  requireContext: async () => ({
    user: HER,
    companyId: 'c1',
    storeId: 'store-jo',
    countryId: 'country-jo',
    country: { code: 'JO', minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' },
    // `seesAllCountries(user)`, as the real requireContext reads it once for every door.
    seesAllStores: who.seesAll,
  }),
}));
vi.mock('@/lib/authorization', async (orig) => ({
  ...(await orig<typeof import('@/lib/authorization')>()),
  requirePermission: async () => HER,
  can: () => true,
}));

import { DELETE, PATCH } from './route';
import { POST as COUNT } from './opening-count/route';
import { POST as PICTURE } from './image/route';

const wallet = (id: string, storeId: string | null, name: string) => ({
  id, companyId: 'c1', storeId, countryId: 'country-jo', name, isActive: true, openingBalance: 0,
  imageKey: null, iconKey: null, colorKey: null, country: { minorUnit: 3 },
});

beforeEach(() => {
  vi.clearAllMocks();
  who.seesAll = false;
  seed.wallets = [wallet('w-jo', 'store-jo', 'صندوق عمّان'), wallet('w-sy', 'store-sy', 'صندوق دمشق'), wallet('w-none', null, 'صندوق بلا متجر')];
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
  recordOpeningCount.mockImplementation(async (_tx: unknown, input: { countedAmount: number; countedByName: string; countedAt: Date }) => ({
    previousOpening: 0,
    countedAmount: input.countedAmount,
    count: { countedByName: input.countedByName, countedAt: input.countedAt },
  }));
  saveProductImage.mockResolvedValue({ storageKey: 'companies/c1/products/w/x.webp', fileSize: 1024 });
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const count = (id: string) =>
  COUNT(
    new Request(`http://x/api/finance/wallets/${id}/opening-count`, {
      method: 'POST',
      body: JSON.stringify({ countedAmount: 125.5, countedByName: 'محاسبة تجريبية', countedAt: '2026-12-01T09:00:00.000Z' }),
    }),
    params(id)
  );
const picture = (id: string) => {
  const form = new FormData();
  form.append('file', new File([new Uint8Array(1024)], 'logo.png', { type: 'image/png' }));
  return PICTURE(new Request(`http://x/api/finance/wallets/${id}/image`, { method: 'POST', body: form }), params(id));
};
const stop = (id: string) =>
  PATCH(new Request(`http://x/api/finance/wallets/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive: false }) }), params(id));
const remove = (id: string) => DELETE(new Request(`http://x/api/finance/wallets/${id}`, { method: 'DELETE' }), params(id));
const byId = (id: string) => seed.wallets.find((w) => w.id === id);

describe('standing in the Jordanian store, limited to her store, with the wallets’ keys', () => {
  it('the Syrian store’s wallet is not found for an opening count — and nothing is counted', async () => {
    expect((await count('w-sy')).status).toBe(404);
    expect(recordOpeningCount).not.toHaveBeenCalled();
  });

  it('the Syrian store’s wallet is not found for a picture — and nothing is stored', async () => {
    expect((await picture('w-sy')).status).toBe(404);
    expect(saveProductImage).not.toHaveBeenCalled();
  });

  it('a wallet of no store is not found on any door — and stays as it was', async () => {
    expect((await count('w-none')).status).toBe(404);
    expect((await picture('w-none')).status).toBe(404);
    expect((await stop('w-none')).status).toBe(404);
    expect((await remove('w-none')).status).toBe(404);
    expect(recordOpeningCount).not.toHaveBeenCalled();
    expect(saveProductImage).not.toHaveBeenCalled();
    expect(byId('w-none')).toMatchObject({ isActive: true });
  });

  it('the control: her own store’s wallet is counted and pictured as before', async () => {
    expect((await count('w-jo')).status).toBe(201);
    expect(recordOpeningCount).toHaveBeenCalledTimes(1);
    expect((await picture('w-jo')).status).toBe(200);
    expect(saveProductImage).toHaveBeenCalledTimes(1);
  });
});

describe('somebody who enters every store (the owner, a manager), standing in the Jordanian store', () => {
  beforeEach(() => {
    who.seesAll = true;
  });

  it('counts, pictures, stops and deletes a wallet of no store', async () => {
    expect((await count('w-none')).status).toBe(201);
    expect((await picture('w-none')).status).toBe(200);
    expect((await stop('w-none')).status).toBe(200);
    expect(byId('w-none')).toMatchObject({ isActive: false });
    expect((await remove('w-none')).status).toBe(200);
    expect(byId('w-none')).toBeUndefined();
  });

  it('another store’s wallet is still managed from that store, not from this one', async () => {
    expect((await count('w-sy')).status).toBe(404);
    expect((await picture('w-sy')).status).toBe(404);
    expect((await stop('w-sy')).status).toBe(404);
    expect((await remove('w-sy')).status).toBe(404);
    expect(byId('w-sy')).toMatchObject({ isActive: true });
  });
});
