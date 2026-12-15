import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — S30b · the receipts door of a courier statement (`POST` and `GET …/receipts`) for a country whose money mode is OFF, SHADOW or ON (the REAL door over a recording fake).
 *
 *  · OFF: the door is what it was — `walletId` required, no ERP field read, the row written has no `erpWalletId` key even when the body carries one, `GET` answers `{ mode }` and nothing else.
 *  · SHADOW: the local wallet path as always AND `erpWalletId` stored beside it when one was sent (an ERP wallet of this store, in this currency); none sent = today's row.
 *  · ON: the wallet is the store's ERP wallet — active, linked through `ErpWalletStore`, in the statement's currency — stored as `erpWalletId` with NO local wallet (`walletId` null); the local wallet
 *    table is never read; an unlinked, unknown or other-currency wallet is refused with its code and nothing is written; no ERP wallet at all is `ERP_WALLET_REQUIRED`; the link off is `ERP_LINK_OFF`.
 *  · `GET` offers exactly the wallets the door would accept.
 * ═════════════════════════════════════════════════════════════════
 */

type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const state = {
    mode: 'OFF', linkOn: true, wallets: [] as Row[], links: [] as Row[], created: [] as Row[], reads: [] as string[],
    statement: {} as Row,
  };
  const tx = {
    courierStatement: { updateMany: vi.fn(async () => ({ count: 1 })) },
    statementReceipt: { create: vi.fn(async ({ data }: { data: Row }) => { state.created.push(data); return { ...data }; }) },
  };
  const db = {
    courierStatement: { findFirst: vi.fn(async () => state.statement) },
    wallet: { findFirst: vi.fn(async () => { state.reads.push('wallet'); return { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'الصندوق', currencyCode: 'JOD', countryId: 'k1', country: { name: 'الأردن' } }; }) },
    erpWallet: {
      findFirst: vi.fn(async ({ where }: { where: Row }) => state.wallets.find((w) => w.id === where.id && w.isActive) ?? null),
      findMany: vi.fn(async ({ where }: { where: Row }) => state.wallets.filter((w) => where.id.in.includes(w.id) && w.isActive && w.currency === where.currency)),
    },
    erpWalletStore: {
      findFirst: vi.fn(async ({ where }: { where: Row }) => state.links.find((l) => l.walletRef === where.walletRef && l.storeId === where.storeId) ?? null),
      findMany: vi.fn(async () => state.links),
    },
    statementReceipt: { findFirst: vi.fn(async () => null) },
    systemSetting: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => (where.key.startsWith('erp.money.mode') ? { value: JSON.stringify({ mode: state.mode }) } : where.key.startsWith('erp.link') ? { value: JSON.stringify({ on: state.linkOn }) } : null)) },
    $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  return { state, db, tx, requireContext: vi.fn(), requirePermission: vi.fn(), logAudit: vi.fn(), receiptGap: vi.fn(async () => ({ gap: 0 })) };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/settlement', async (orig) => ({ ...(await orig<typeof import('@/lib/settlement')>()), receiptGap: () => h.receiptGap() }));

import { GET, POST } from './[id]/receipts/route';

const S = h.state;
const LOCAL = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const params = { params: Promise.resolve({ id: 'st1' }) };
const post = (body: Row) => POST(new Request('http://x.test/api/finance/statements/st1/receipts', { method: 'POST', body: JSON.stringify({ amount: 10, ...body }) }), params);
const json = async (r: Response) => (await r.json()) as Row;
const erpWallet = (over: Row = {}) => ({ id: 'erpw-1', name: 'محفظة المتجر', currency: 'JOD', isActive: true, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  S.mode = 'OFF'; S.linkOn = true; S.created = []; S.reads = [];
  S.statement = { id: 'st1', status: 'IMPORTED', approvedAt: null, currencyCode: 'JOD', reference: 'ST-1', fileHash: 'ab'.repeat(32) };
  S.wallets = [erpWallet(), erpWallet({ id: 'erpw-usd', currency: 'USD', name: 'دولار' }), erpWallet({ id: 'erpw-off', isActive: false })];
  S.links = [{ walletRef: 'erpw-1', storeId: 's1' }, { walletRef: 'erpw-usd', storeId: 's1' }, { walletRef: 'erpw-off', storeId: 's1' }];
  h.requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', country: { id: 'k1', minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' } });
  h.requirePermission.mockResolvedValue({});
});

describe('OFF — the door of today', () => {
  it('walletId is required, an ERP wallet in the body is not read, and the row has no erpWalletId', async () => {
    const bad = await post({ erpWalletId: 'erpw-1' });
    expect(bad.status).toBe(400);
    const ok = await post({ walletId: LOCAL, erpWalletId: 'erpw-1' });
    expect(ok.status).toBe(201);
    expect(S.created[0]).toMatchObject({ walletId: LOCAL, currencyCode: 'JOD' });
    expect(S.created[0]).not.toHaveProperty('erpWalletId');
    expect(h.db.erpWallet.findFirst).not.toHaveBeenCalled();
  });

  it('GET answers only the mode', async () => {
    const res = await GET(new Request('http://x.test'), params);
    expect(await json(res)).toEqual({ mode: 'OFF' });
  });
});

describe('SHADOW — the local wallet and the ERP wallet beside it', () => {
  beforeEach(() => { S.mode = 'SHADOW'; });

  it('with an ERP wallet: both are stored', async () => {
    const res = await post({ walletId: LOCAL, erpWalletId: 'erpw-1' });
    expect(res.status).toBe(201);
    expect(S.created[0]).toMatchObject({ walletId: LOCAL, erpWalletId: 'erpw-1' });
  });

  it('with none: today\'s row, no erpWalletId', async () => {
    const res = await post({ walletId: LOCAL });
    expect(res.status).toBe(201);
    expect(S.created[0]).not.toHaveProperty('erpWalletId');
  });

  it('an ERP wallet not linked to the store is refused and nothing is written', async () => {
    S.links = [];
    const res = await post({ walletId: LOCAL, erpWalletId: 'erpw-1' });
    expect(res.status).toBe(403);
    expect((await json(res)).code).toBe('WALLET_NOT_LINKED_TO_STORE');
    expect(S.created).toEqual([]);
  });

  it('an ERP wallet in another currency than the local one is refused', async () => {
    S.links.push({ walletRef: 'erpw-usd', storeId: 's1' });
    // the statement is JOD, so the ERP wallet check refuses a USD wallet first
    const res = await post({ walletId: LOCAL, erpWalletId: 'erpw-usd' });
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('WALLET_CURRENCY_MISMATCH');
    expect(S.created).toEqual([]);
  });

  it('no wallet at all is still the old refusal', async () => {
    const res = await post({});
    expect(res.status).toBe(400);
  });
});

describe('ON — the ERP wallet is the only wallet', () => {
  beforeEach(() => { S.mode = 'ON'; });

  it('stores erpWalletId and NO local wallet; the local wallet table is never read', async () => {
    const res = await post({ erpWalletId: 'erpw-1' });
    expect(res.status).toBe(201);
    expect(S.created[0]).toMatchObject({ walletId: null, erpWalletId: 'erpw-1', currencyCode: 'JOD', amount: 10 });
    expect(S.reads).not.toContain('wallet');
    expect(h.db.wallet.findFirst).not.toHaveBeenCalled();
    expect(h.logAudit.mock.calls[0][0].newData).toMatchObject({ erpWalletId: 'erpw-1', wallet: 'محفظة المتجر' });
  });

  it('an unlinked ERP wallet is refused (403) and nothing is written', async () => {
    S.links = [];
    const res = await post({ erpWalletId: 'erpw-1' });
    expect(res.status).toBe(403);
    expect((await json(res)).code).toBe('WALLET_NOT_LINKED_TO_STORE');
    expect(S.created).toEqual([]);
    expect(h.db.$transaction).not.toHaveBeenCalled();
  });

  it('an unknown or stopped ERP wallet is refused (404)', async () => {
    const stopped = await post({ erpWalletId: 'erpw-off' });
    const unknown = await post({ erpWalletId: 'nope' });
    expect([stopped.status, unknown.status]).toEqual([404, 404]);
    expect(S.created).toEqual([]);
  });

  it('a wallet in another currency than the statement is refused (409)', async () => {
    const res = await post({ erpWalletId: 'erpw-usd' });
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('WALLET_CURRENCY_MISMATCH');
    expect(S.created).toEqual([]);
  });

  it('sending only a local wallet is ERP_WALLET_REQUIRED (the local one is never used)', async () => {
    const res = await post({ walletId: LOCAL });
    expect(res.status).toBe(400);
    expect((await json(res)).code).toBe('ERP_WALLET_REQUIRED');
    expect(S.created).toEqual([]);
  });

  it('the link off is refused (ERP_LINK_OFF)', async () => {
    S.linkOn = false;
    const res = await post({ erpWalletId: 'erpw-1' });
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('ERP_LINK_OFF');
    expect(S.created).toEqual([]);
  });

  it('GET offers the active wallets linked to the store in the statement\'s currency — exactly what the door accepts', async () => {
    const res = await GET(new Request('http://x.test'), params);
    const body = await json(res);
    expect([body.mode, body.currency, body.wallets.map((w: Row) => w.id)]).toEqual(['ON', 'JOD', ['erpw-1']]);
  });
});
