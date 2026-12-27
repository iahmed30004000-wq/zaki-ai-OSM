/**
 * F-25 · A-080 — THE STATEMENTS LIST READS THE SAME NUMBER OF TIMES WHATEVER THE PAGE HOLDS.
 *
 * Each statement's gap used to be asked of `receiptGap` — a read of the statement and a read of its receipts — once per statement
 * of the page, although the page's own read already holds both (the receipts are included). A page of a hundred was two hundred
 * reads more. The gap is now `receiptGap`'s own arithmetic (`receiptGapOf`) over what the page read: the count of reads does not
 * grow with the page, and the figure is the one `receiptGap` gives for the same rows.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const state = { total: 0, rows: [] as Record<string, unknown>[] };
  const calls: string[] = [];
  const counted = <T extends Record<string, (...a: never[]) => unknown>>(model: string, methods: T): T =>
    Object.fromEntries(
      Object.entries(methods).map(([name, fn]) => [name, vi.fn(async (...a: never[]) => (calls.push(`${model}.${name}`), fn(...a)))])
    ) as unknown as T;
  const db = {
    company: counted('company', { findUnique: () => ({ settings: '{}' }) }),
    courierStatement: counted('courierStatement', {
      count: () => state.total,
      findMany: () => state.rows,
      // what `receiptGap` would read, one statement at a time — so the old route answers, and is counted
      findUnique: ({ where }: { where: { id: string } }) => state.rows.find((r) => r.id === where.id) ?? null,
    }),
    statementReceipt: counted('statementReceipt', {
      findMany: ({ where }: { where: { statementId: string } }) => (state.rows.find((r) => r.id === where.statementId)?.receipts as unknown[]) ?? [],
    }),
    settlementMatch: counted('settlementMatch', { groupBy: () => [] }),
  };
  return { db, state, calls };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: async () => ({ companyId: 'c1', storeId: 's1', country: { minorUnit: 3 } }) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: async () => undefined }));
vi.mock('@/lib/audit', () => ({ logAudit: vi.fn() }));

import { GET } from './route';
import { receiptGap } from '@/lib/settlement';
import { forgetPerLineSwitch } from '@/lib/per-line-settlement-switch';
import { forgetDifferencesSettings } from '@/lib/differences-box-settings';

const statement = (id: string) => ({
  id, reference: `R-${id}`, fileName: `${id}.xlsx`, status: 'RECEIPTED', approvedAt: null, matchingClosedAt: null,
  fileHash: 'h', currencyCode: 'JOD', totalAmount: 30, gapExplanation: null, createdAt: new Date('2026-12-01T10:00:00Z'),
  periodFrom: null, periodTo: null, _count: { lines: 1, receipts: 2, matches: 0 },
  receipts: [
    { id: `${id}-r1`, amount: 12.5, currencyCode: 'JOD', exchangeRate: null, receivedAt: new Date(), note: null, proofName: null, proofMime: null, proofSize: null, erpWalletId: null, wallet: { name: 'الصندوق' } },
    { id: `${id}-r2`, amount: 10, currencyCode: 'USD', exchangeRate: 0.709, receivedAt: new Date(), note: null, proofName: null, proofMime: null, proofSize: null, erpWalletId: null, wallet: { name: 'الصندوق' } },
  ],
});

async function readsFor(n: number) {
  h.calls.length = 0;
  forgetPerLineSwitch(); // the owner's switch is cached between requests: each count starts from the same cold read
  forgetDifferencesSettings(); // and so is «الفروقات»'s (item د)
  h.state.rows = Array.from({ length: n }, (_, i) => statement(`s${i}`));
  h.state.total = n;
  const res = await GET(new Request('http://x/api/finance/statements'));
  expect(res.status).toBe(200);
  return { reads: [...h.calls], body: (await res.json()) as { statements: { id: string; gap: unknown }[] } };
}

beforeEach(() => vi.clearAllMocks());

describe('the statements list', () => {
  it('reads the same number of times for one statement and for fifty — no read per statement', async () => {
    const one = await readsFor(1);
    const fifty = await readsFor(50);
    expect(fifty.reads).toEqual(one.reads);
    expect(fifty.reads.filter((r) => r === 'courierStatement.findUnique' || r === 'statementReceipt.findMany')).toEqual([]);
  });

  it('and each gap is the figure `receiptGap` gives for the same statement and receipts', async () => {
    const { body } = await readsFor(1);
    const row = h.state.rows[0] as ReturnType<typeof statement>;
    const tx = {
      courierStatement: { findUnique: async () => row },
      statementReceipt: { findMany: async () => row.receipts },
    };
    expect(body.statements[0].gap).toEqual(await receiptGap(tx as never, row.id, 3));
  });
});
