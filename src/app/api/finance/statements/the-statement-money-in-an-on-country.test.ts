import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — S30 · the statement's approval and receipts in a country whose money mode is ON, SHADOW or OFF (the REAL doors over a recording fake).
 *
 *  · ON: the approval writes NO local wallet movement and opens no transaction at all; a SECOND press is still `ALREADY_APPROVED` (asked before the mode, as it always was) and tells
 *    nothing; the receipts door refuses before it reads a wallet. Both say `ERP_STATEMENT_MONEY_PENDING` — the ERP half of the approval needs a place on the receipt row for the ERP
 *    wallet, which is a migration the owner decides (S30 report). Nothing is written, nothing is staged.
 *  · SHADOW and OFF: the approval goes the road it always went (its transaction is opened; the golden `a-clean-approval-writes.golden.json` pins what it writes) and nothing here
 *    changes it.
 * ═════════════════════════════════════════════════════════════════
 */

type Row = Record<string, any>;
const h = vi.hoisted(() => {
  const state = { settings: new Map<string, string>(), statement: {} as Row, reads: [] as string[] };
  const db = {
    systemSetting: { findUnique: vi.fn(async ({ where }: Row) => (state.settings.has(where.key) ? { value: state.settings.get(where.key) } : null)) },
    courierStatement: { findFirst: vi.fn(async () => state.statement), updateMany: vi.fn(async () => ({ count: 1 })) },
    wallet: { findFirst: vi.fn(async () => { state.reads.push('wallet'); return null; }) },
    statementReceipt: { findFirst: vi.fn(async () => null) },
    $transaction: vi.fn(async () => { throw new Error('REACHED_TODAYS_TRANSACTION'); }),
  };
  return {
    state, db, recordMovement: vi.fn(), logAudit: vi.fn(), requireContext: vi.fn(), requirePermission: vi.fn(),
    receiptGap: vi.fn(async () => ({ gap: 0, received: 10, expected: 10, needsExplanation: false, unconvertible: 0 })),
    outbox: vi.fn(),
  };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => h.requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => h.requirePermission(...a), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }));
vi.mock('@/lib/wallets', () => ({ recordMovement: (...a: unknown[]) => h.recordMovement(...a), reverseHandRows: vi.fn() }));
vi.mock('@/lib/settlement', async (orig) => ({ ...(await orig<typeof import('@/lib/settlement')>()), receiptGap: () => h.receiptGap(), runMatching: vi.fn() }));
vi.mock('@/lib/erp/outbox', async (orig) => ({ ...(await orig<typeof import('@/lib/erp/outbox')>()), recordErpEvent: (...a: unknown[]) => h.outbox(...a) }));
vi.mock('@/lib/apps/events', () => ({ emitErpPoke: async () => 0 }));

import { PATCH } from './[id]/route';
import { POST as addReceipt } from './[id]/receipts/route';

const S = h.state;
const params = { params: Promise.resolve({ id: 'st1' }) };
const approve = () => PATCH(new Request('http://x.test/api/finance/statements/st1', { method: 'PATCH', body: JSON.stringify({ approve: true }) }), params);
const receipt = () => addReceipt(new Request('http://x.test/api/finance/statements/st1/receipts', { method: 'POST', body: JSON.stringify({ walletId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', amount: 10 }) }), params);
const json = async (r: Response) => (await r.json()) as Row;
const open = { id: 'st1', status: 'RECEIPTED', approvedAt: null, fileHash: 'h', gapExplanation: null, currencyCode: 'JOD', reference: 'ST-1', receipts: [{ id: 'r1', walletId: 'w1', amount: 10 }], matches: [{ orderId: 'o1', result: 'MATCHED', resolution: null, statementAmount: 10, statementFee: 0 }] };
const approved = { ...open, status: 'APPROVED', approvedAt: new Date('2026-12-14T10:00:00Z') };

beforeEach(() => {
  vi.clearAllMocks();
  S.settings.clear();
  S.reads = [];
  S.statement = open;
  S.settings.set('erp.link:c1', '{"on":true}');
  h.requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1', countryId: 'k1', country: { id: 'k1', currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' } });
  h.requirePermission.mockResolvedValue({});
});
const mode = (m: string) => S.settings.set('erp.money.mode:k1', `{"mode":"${m}"}`);

describe('ON', () => {
  beforeEach(() => mode('ON'));

  it('the approval is refused before anything is written: no transaction, no wallet movement, no audit row, no outbox row', async () => {
    const res = await approve();
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('ERP_STATEMENT_MONEY_PENDING');
    expect(h.db.$transaction).not.toHaveBeenCalled();
    expect(h.db.courierStatement.updateMany).not.toHaveBeenCalled();
    expect(h.recordMovement).not.toHaveBeenCalled();
    expect(h.logAudit).not.toHaveBeenCalled();
    expect(h.outbox).not.toHaveBeenCalled();
  });

  it('a second approval is refused as it always was (ALREADY_APPROVED), and tells nothing', async () => {
    S.statement = approved;
    const res = await approve();
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('ALREADY_APPROVED');
    expect(h.recordMovement).not.toHaveBeenCalled();
    expect(h.outbox).not.toHaveBeenCalled();
    expect(h.db.$transaction).not.toHaveBeenCalled();
  });

  it('the receipts door refuses before it reads a wallet', async () => {
    S.statement = { id: 'st1', status: 'IMPORTED', approvedAt: null, currencyCode: 'JOD', reference: 'ST-1', fileHash: 'h' };
    const res = await receipt();
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe('ERP_STATEMENT_MONEY_PENDING');
    expect(S.reads).not.toContain('wallet');
    expect(h.db.$transaction).not.toHaveBeenCalled();
  });
});

for (const m of ['OFF', 'SHADOW', null]) {
  describe(`${m ?? 'no mode written'}`, () => {
    beforeEach(() => { if (m) mode(m); });

    it('the approval goes the road it always went: its own transaction is opened', async () => {
      const res = await approve();
      expect(h.db.$transaction).toHaveBeenCalledTimes(1); // the sentinel throws inside: the answer is the generic error, the point is that the door did not stop early
      expect(res.status).toBe(500);
      expect(h.outbox).not.toHaveBeenCalled();
    });

    it('a second approval is ALREADY_APPROVED, as ever', async () => {
      S.statement = approved;
      const res = await approve();
      expect(res.status).toBe(409);
      expect((await json(res)).code).toBe('ALREADY_APPROVED');
    });

    it('the receipts door reads its wallet as always', async () => {
      S.statement = { id: 'st1', status: 'IMPORTED', approvedAt: null, currencyCode: 'JOD', reference: 'ST-1', fileHash: 'h' };
      const res = await receipt();
      expect(S.reads).toContain('wallet');
      expect(res.status).toBe(404); // «المحفظة غير موجودة» from the fake: the door got as far as it always did
    });
  });
}
