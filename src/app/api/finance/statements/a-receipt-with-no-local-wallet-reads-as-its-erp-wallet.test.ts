import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — S30b · every reader of a statement receipt's wallet reads a receipt with NO local wallet (an ON country's: `walletId` null, `erpWalletId` set) as its ERP wallet, and never throws.
 *
 *  · the statements list, the manual (handover) list, the statement's detail, the receipt's removal and the import's removal all name the wallet by the mirrored ERP name, or by «محفظة الإدارة العامة»
 *    when the mirror does not hold it (or cannot be read) — a receipt WITH a local wallet reads as before, and costs no read of the mirror;
 *  · the detail keeps the shape the screens know (`wallet: { id, name, currencyCode }`), never null;
 *  · the list and manual answers carry `erpMode` only in a SHADOW or ON country.
 * ═════════════════════════════════════════════════════════════════
 */

type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const state = { mode: 'OFF', mirror: [] as Row[], mirrorBroken: false, receipts: [] as Row[], mirrorReads: 0 };
  const statementRow = () => ({
    id: 'st1', reference: 'ST-1', fileName: 'f.xlsx', status: 'RECEIPTED', approvedAt: null, matchingClosedAt: null, createdAt: new Date('2026-12-14T10:00:00Z'), periodFrom: null, periodTo: null,
    totalAmount: 20, currencyCode: 'JOD', deliveryProviderId: 'p1', storeId: 's1', companyId: 'c1', fileHash: 'manual:abc', gapExplanation: null,
    _count: { lines: 1, receipts: state.receipts.length, matches: 1 }, receipts: state.receipts, lines: [], matches: [],
  });
  const db = {
    courierStatement: {
      count: vi.fn(async () => 1),
      findMany: vi.fn(async () => [statementRow()]),
      findFirst: vi.fn(async () => statementRow()),
      deleteMany: vi.fn(async () => ({ count: 1 })),
      updateMany: vi.fn(async () => ({ count: 1 })),
      update: vi.fn(async () => ({})),
    },
    settlementMatch: { groupBy: vi.fn(async () => []) },
    statementReceipt: { findFirst: vi.fn(async () => ({ ...state.receipts[0], statement: { status: 'RECEIPTED', approvedAt: null } })), deleteMany: vi.fn(async () => ({ count: 1 })), count: vi.fn(async () => 0) },
    deliveryProvider: { findMany: vi.fn(async () => [{ id: 'p1', name: 'باشا' }]) },
    orderActivity: { findMany: vi.fn(async () => []) },
    erpWallet: {
      findMany: vi.fn(async ({ where }: { where: Row }) => {
        state.mirrorReads += 1;
        if (state.mirrorBroken) throw new Error('mirror down');
        return state.mirror.filter((w) => where.id.in.includes(w.id));
      }),
    },
    systemSetting: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => (where.key.startsWith('erp.money.mode') ? { value: JSON.stringify({ mode: state.mode }) } : null)) },
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(db)),
  };
  return { state, db, requireContext: vi.fn(), requirePermission: vi.fn(), logAudit: vi.fn(), receiptGap: vi.fn(async () => ({ claimed: 20, received: 20, gap: 0, unconvertible: 0, needsExplanation: false, explained: false })) };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/settlement', async (orig) => ({ ...(await orig<typeof import('@/lib/settlement')>()), receiptGap: () => h.receiptGap() }));
vi.mock('@/lib/per-line-settlement-switch', () => ({ perLineSettlementOn: async () => false }));
vi.mock('@/lib/settlement-proof', async (orig) => ({ ...(await orig<typeof import('@/lib/settlement-proof')>()), removeProofFile: vi.fn(async () => undefined) }));
vi.mock('@/lib/decision-facts', async (orig) => ({ ...(await orig<any>()), loadDecisionFacts: async () => new Map() }));

import { GET as list } from './route';
import { GET as manual } from './manual/route';
import { GET as detail, DELETE as undoImport } from './[id]/route';
import { DELETE as removeReceipt } from './[id]/receipts/[receiptId]/route';
import { ERP_WALLET_WORD, erpWalletNames, receiptWalletName } from '@/lib/receipt-wallet';

const S = h.state;
const base = { id: 'r1', amount: 20, currencyCode: 'JOD', exchangeRate: null, receivedAt: new Date('2026-12-14T09:00:00Z'), note: null, proofName: null, proofMime: null, proofSize: null, proofKey: null, proofHash: null };
const erpOnly = { ...base, walletId: null, erpWalletId: 'erpw-1', wallet: null };
const localOne = { ...base, id: 'r2', walletId: 'w1', erpWalletId: null, wallet: { id: 'w1', name: 'الصندوق', currencyCode: 'JOD' } };
const params = { params: Promise.resolve({ id: 'st1' }) };
const req = (url = 'http://x.test/api/finance/statements?limit=25') => new Request(url);

beforeEach(() => {
  vi.clearAllMocks();
  S.mode = 'OFF'; S.mirrorBroken = false; S.mirrorReads = 0;
  S.mirror = [{ id: 'erpw-1', name: 'محفظة المتجر' }];
  S.receipts = [erpOnly];
  h.requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', country: { id: 'k1', minorUnit: 3, currencyCode: 'JOD', timezone: 'Asia/Amman' } });
  h.requirePermission.mockResolvedValue({});
});

describe('the helper', () => {
  it('a local wallet is its own name and costs no read of the mirror', async () => {
    const names = await erpWalletNames(h.db as never, 'c1', [localOne]);
    expect(S.mirrorReads).toBe(0);
    expect(receiptWalletName(localOne, names)).toBe('الصندوق');
  });
  it('an ERP-only receipt is the mirrored name, one read for any number of receipts', async () => {
    const names = await erpWalletNames(h.db as never, 'c1', [erpOnly, { ...erpOnly, id: 'r3' }, localOne]);
    expect(S.mirrorReads).toBe(1);
    expect(receiptWalletName(erpOnly, names)).toBe('محفظة المتجر');
  });
  it('a wallet the mirror does not hold, an unreadable mirror and a receipt with neither wallet read as the general word — never null, never a throw', async () => {
    S.mirror = [];
    expect(receiptWalletName(erpOnly, await erpWalletNames(h.db as never, 'c1', [erpOnly]))).toBe(ERP_WALLET_WORD);
    S.mirrorBroken = true;
    expect(receiptWalletName(erpOnly, await erpWalletNames(h.db as never, 'c1', [erpOnly]))).toBe(ERP_WALLET_WORD);
    expect(receiptWalletName({ wallet: null, erpWalletId: null }, new Map())).toBe(ERP_WALLET_WORD);
  });
});

describe('the readers', () => {
  it('the statements list names the ERP wallet; OFF adds no erpMode key', async () => {
    const body = (await (await list(req())).json()) as Row;
    expect(body.statements[0].receipts[0].wallet).toBe('محفظة المتجر');
    expect(body.statements[0]).not.toHaveProperty('erpMode');
  });

  it('the statements list in an ON country carries erpMode, and a mirror that does not answer still lists', async () => {
    S.mode = 'ON'; S.mirrorBroken = true;
    const res = await list(req());
    expect(res.status).toBe(200);
    const body = (await res.json()) as Row;
    expect(body.statements[0].erpMode).toBe('ON');
    expect(body.statements[0].receipts[0].wallet).toBe(ERP_WALLET_WORD);
  });

  it('the statements list with a local wallet is what it was and reads no mirror', async () => {
    S.receipts = [localOne];
    const body = (await (await list(req())).json()) as Row;
    expect(body.statements[0].receipts[0].wallet).toBe('الصندوق');
    expect(S.mirrorReads).toBe(0);
  });

  it('the manual (handover) list names the ERP wallet and carries erpMode in SHADOW', async () => {
    S.mode = 'SHADOW';
    const res = await manual(req('http://x.test/api/finance/statements/manual'));
    const body = (await res.json()) as Row;
    expect(res.status).toBe(200);
    expect(body.handovers[0].erpMode).toBe('SHADOW');
    expect(body.handovers[0].receipts[0].wallet).toBe('محفظة المتجر');
  });

  it('the detail keeps the shape the screens read: wallet is an object with a name, never null', async () => {
    const res = await detail(req('http://x.test/api/finance/statements/st1'), params);
    const body = (await res.json()) as Row;
    expect(res.status).toBe(200);
    expect(body.statement.receipts[0].wallet).toEqual({ id: 'erpw-1', name: 'محفظة المتجر', currencyCode: 'JOD' });
  });

  it('removing a receipt of an ON country writes the ERP wallet\'s name in the audit row and does not throw', async () => {
    const res = await removeReceipt(req(), { params: Promise.resolve({ id: 'st1', receiptId: 'r1' }) });
    expect(res.status).toBe(200);
    expect(h.logAudit.mock.calls[0][0].previousData.wallet).toBe('محفظة المتجر');
  });

  it('taking back an import whose receipts have no local wallet does not throw and says the ERP wallet', async () => {
    const res = await undoImport(req(), params);
    expect(res.status).toBe(200);
    const audit = h.logAudit.mock.calls.map((c) => c[0]).find((a: Row) => a.action === 'STATEMENT_IMPORT_UNDONE');
    expect(audit.previousData.receipts[0].wallet).toBe('محفظة المتجر');
  });
});
