import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The statements list, read only on the money (the owner's order of 2/1/2027): a row carries `erpUrl` ONLY when it is approved, carries no receipt of ours and the country is not OFF; the address is read
 * once for the page, and not at all when no row needs it. An open statement, one with a receipt, or a country with the link OFF never gets it.
 */
type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const state = { mode: 'OFF', approved: false, receipts: [] as Row[], reads: 0 };
  const statementRow = () => ({
    id: 'st1', reference: 'ST-1', fileName: 'f.xlsx', status: state.approved ? 'APPROVED' : 'MATCHED', approvedAt: state.approved ? new Date('2027-01-02T10:00:00Z') : null, matchingClosedAt: null,
    createdAt: new Date('2027-01-01T10:00:00Z'), periodFrom: null, periodTo: null, totalAmount: 20, currencyCode: 'JOD', deliveryProviderId: 'p1', storeId: 's1', companyId: 'c1', fileHash: 'abc', gapExplanation: null,
    _count: { lines: 1, receipts: state.receipts.length, matches: 1 }, receipts: state.receipts, lines: [], matches: [],
  });
  const db = {
    courierStatement: { count: vi.fn(async () => 1), findMany: vi.fn(async () => [statementRow()]) },
    settlementMatch: { groupBy: vi.fn(async () => []) },
    deliveryProvider: { findMany: vi.fn(async () => [{ id: 'p1', name: 'باشا' }]) },
    orderActivity: { findMany: vi.fn(async () => []) },
    erpWallet: { findMany: vi.fn(async () => []) },
    systemSetting: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => (where.key.startsWith('erp.money.mode') ? { value: JSON.stringify({ mode: state.mode }) } : null)) },
    $queryRaw: vi.fn(async () => []),
  };
  return { state, db, requireContext: vi.fn(), requirePermission: vi.fn(), receiptGap: vi.fn(async () => ({ claimed: 20, received: 0, gap: 20, unconvertible: 0, needsExplanation: false, explained: false })) };
});
vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/settlement', async (orig) => ({ ...(await orig<typeof import('@/lib/settlement')>()), receiptGap: () => h.receiptGap() }));
vi.mock('@/lib/per-line-settlement-switch', () => ({ perLineSettlementOn: async () => false }));
vi.mock('@/lib/decision-facts', async (orig) => ({ ...(await orig<any>()), loadDecisionFacts: async () => new Map() }));
vi.mock('@/lib/erp/erp-open-link', () => ({ erpOpenLink: async () => { h.state.reads += 1; return 'https://erp.example.test'; } }));
vi.mock('@/lib/erp/approval-without-receipt', () => ({ receiptsOptional: async () => false }));

import { GET as list } from './route';

const S = h.state;
const read = async () => ((await (await list(new Request('http://x.test/api/finance/statements?limit=25'))).json()) as Row).statements[0];
const local = { id: 'r2', walletId: 'w1', erpWalletId: null, amount: 20, currencyCode: 'JOD', exchangeRate: null, receivedAt: new Date('2027-01-01T09:00:00Z'), note: null, proofName: null, proofMime: null, proofSize: null, proofKey: null, proofHash: null, wallet: { id: 'w1', name: 'الصندوق', currencyCode: 'JOD' } };

beforeEach(() => {
  vi.clearAllMocks();
  S.mode = 'SHADOW'; S.approved = true; S.receipts = []; S.reads = 0;
  h.requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', country: { id: 'k1', minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' } });
  h.requirePermission.mockResolvedValue({});
});

describe('erpUrl on the list', () => {
  it('an approved statement with no receipt of ours, in a country told about: carries it, read once', async () => {
    expect((await read()).erpUrl).toBe('https://erp.example.test');
    expect(S.reads).toBe(1);
  });
  it('an open statement: no key, and the address is not even read', async () => {
    S.approved = false;
    expect(await read()).not.toHaveProperty('erpUrl');
    expect(S.reads).toBe(0);
  });
  it('an approved statement WITH a receipt: no key (today’s row)', async () => {
    S.receipts = [local];
    expect(await read()).not.toHaveProperty('erpUrl');
    expect(S.reads).toBe(0);
  });
  it('a country with the link OFF: no key, no read', async () => {
    S.mode = 'OFF';
    expect(await read()).not.toHaveProperty('erpUrl');
    expect(S.reads).toBe(0);
  });
});
