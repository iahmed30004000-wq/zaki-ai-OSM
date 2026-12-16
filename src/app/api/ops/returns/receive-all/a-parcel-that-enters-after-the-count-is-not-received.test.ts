import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * F-19 · A-051 (D-15 option «أ») — «استلام الكل» RECEIVES WHAT WAS IN THE LIST WHEN SHE COUNTED.
 *
 * The audit's characterisation (`proofs/verify/verify4-receive-all.test.ts`) pinned the old door: she counted 40, three parcels
 * were marked «رفض / ملغى» at tracking before her press (still in the courier's van), and the walk received 43, reading no count
 * or moment from the body. Its expectations are turned round here:
 *
 *   · the body carries `countedAt` — the moment of the list she counted (the GET's own answer) — and the walk asks the database
 *     only for parcels whose row was last written at or before it: the 40 are received, the 3 are not;
 *   · the last answer says how many entered after the count (`enteredAfterCount: 3`), and the result line says it;
 *   · a body without `countedAt` (scripts, the phone app) walks what the filter holds, as before.
 *
 * Fakes only: the order table answers `findMany` and `count` by the `updatedAt` clause it is given.
 * ═══════════════════════════════════════════════════════════════════════
 */

type Row = { id: string; updatedAt: Date };

const { db, requireContext, receiveReturn, logAudit, pending } = vi.hoisted(() => ({
  db: { order: { findMany: vi.fn(), count: vi.fn() } },
  requireContext: vi.fn(),
  receiveReturn: vi.fn(),
  logAudit: vi.fn(),
  pending: { rows: [] as Row[] },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: vi.fn(), can: () => true }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/return-receipt', () => ({ receiveReturn: (...a: unknown[]) => receiveReturn(...a), isReceiptRace: () => false }));
vi.mock('@/lib/warehouses', () => ({ reachesWarehouse: () => true }));
vi.mock('@/lib/apps/desk-announce', () => ({ deskAnnounceMode: async () => 'OFF', announceDeskMoves: async () => undefined }));
vi.mock('@/lib/returns-receive-all-chunk', () => ({ receiveAllChunk: async () => 50 }));

import { POST as receiveAll } from './route';
import { addAnswer, emptyTotals, receiveAllLine } from '@/lib/returns-receive-all';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COUNTED = new Date('2026-12-16T09:00:00.000Z');
const BEFORE = new Date('2026-12-16T08:30:00.000Z');
const AFTER = new Date('2026-12-16T09:05:00.000Z');

/** The `updatedAt` clause the door put in its question, if any. */
function updatedClause(where: { AND?: Record<string, unknown>[] }): { lte?: Date; gt?: Date } | null {
  const c = (where.AND ?? []).find((x) => 'updatedAt' in x) as { updatedAt: { lte?: Date; gt?: Date } } | undefined;
  return c?.updatedAt ?? null;
}
const holds = (r: Row, u: { lte?: Date; gt?: Date } | null) =>
  !u || ((u.lte === undefined || r.updatedAt <= u.lte) && (u.gt === undefined || r.updatedAt > u.gt));

const press = async (extra: Record<string, unknown>) => {
  const res = await receiveAll(
    new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // the screen's body (`ReturnsScreen.tsx`), plus what the case adds
      body: JSON.stringify({ view: 'pending', status: 'all', courier: 'all', age: 'all', barcode: 'all', countedAndInspected: true, cursor: null, ...extra }),
    })
  );
  return { status: res.status, body: (await res.json()) as { received: number; nextCursor: string | null; enteredAfterCount?: number } };
};

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1', name: 'مالك تجريبي' }, companyId: 'c1', storeId: 's1', country: { minorUnit: 3 } });
  logAudit.mockResolvedValue(undefined);
  receiveReturn.mockResolvedValue({ ok: true });
  // she counted 40; 3 were marked «رفض / ملغى» at tracking after her count (their row was written then)
  pending.rows = [
    ...Array.from({ length: 40 }, (_, i) => ({ id: uuid(i + 1), updatedAt: BEFORE })),
    ...Array.from({ length: 3 }, (_, i) => ({ id: uuid(41 + i), updatedAt: AFTER })),
  ];
  db.order.findMany.mockImplementation(async ({ where }: { where: { AND?: Record<string, unknown>[] } }) =>
    pending.rows.filter((r) => holds(r, updatedClause(where))).map(({ id }) => ({ id }))
  );
  db.order.count.mockImplementation(async ({ where }: { where: { AND?: Record<string, unknown>[] } }) =>
    pending.rows.filter((r) => holds(r, updatedClause(where))).length
  );
});

describe('«استلام الكل» with the moment of her count', () => {
  it('a parcel that enters after the moment is not received — 40 received, 3 reported as entered after the count', async () => {
    const res = await press({ countedAt: COUNTED.toISOString() });
    expect(res.status).toBe(200);
    expect(res.body.received).toBe(40);
    expect(receiveReturn).toHaveBeenCalledTimes(40);
    const asked = receiveReturn.mock.calls.map((c) => (c[1] as { orderId: string }).orderId);
    for (const late of [uuid(41), uuid(42), uuid(43)]) expect(asked).not.toContain(late);
    expect(res.body.enteredAfterCount).toBe(3);
    // the question asked of the database names the moment
    expect(updatedClause(db.order.findMany.mock.calls[0][0].where)).toEqual({ lte: COUNTED });
  });

  it('the result line says it, in the owner’s words', () => {
    const t = addAnswer(emptyTotals(), { received: 40, skipped: {}, nextCursor: null, enteredAfterCount: 3 });
    expect(receiveAllLine(t)).toContain('دخل بعد العدّ: 3');
  });

  it('nothing entered after the count: nothing more is said', async () => {
    pending.rows = pending.rows.slice(0, 40);
    const res = await press({ countedAt: COUNTED.toISOString() });
    expect(res.body.received).toBe(40);
    expect(res.body.enteredAfterCount).toBe(0);
    expect(receiveAllLine(addAnswer(emptyTotals(), res.body as never))).not.toContain('دخل بعد العدّ');
  });

  it('a moment that is not a date is refused before anything is read or received', async () => {
    const res = await press({ countedAt: 'yesterday' });
    expect(res.status).toBe(400);
    expect(db.order.findMany).not.toHaveBeenCalled();
    expect(receiveReturn).not.toHaveBeenCalled();
  });
});

describe('«استلام الكل» without a moment (scripts, the phone app) is the walk it always was', () => {
  it('walks what the filter holds at the press: 43 received, no moment asked, nothing counted after', async () => {
    const res = await press({});
    expect(res.status).toBe(200);
    expect(res.body.received).toBe(43);
    expect(receiveReturn).toHaveBeenCalledTimes(43);
    expect(receiveReturn.mock.calls[42][1]).toMatchObject({ orderId: uuid(43), receivedQty: 'WHOLE', damagedQty: 0, chargeCourierFee: false });
    const where = db.order.findMany.mock.calls[0][0].where as Record<string, unknown>;
    expect(Object.keys(where).sort()).toEqual(['AND', 'companyId', 'returnReceipt', 'shippingStatus', 'storeId']);
    expect(JSON.stringify(where)).not.toContain('updatedAt');
    expect(res.body).not.toHaveProperty('enteredAfterCount');
    expect(db.order.count).not.toHaveBeenCalled();
  });
});

/**
 * F-19 round 1 — the age piles are read at the moment of her count too. «أكثر من أسبوع» widens as time passes: read at the press, a
 * parcel that turned eight days old after her count would join a pile she never saw. With a moment the pile's edge is the moment's;
 * without one it is the press's, as always.
 */
describe('«استلام الكل» reads the age pile at the moment she counted', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const PRESS = new Date('2026-12-16T15:00:00.000Z'); // six hours after her count
  afterEach(() => vi.useRealTimers());

  it('with a moment: «أكثر من أسبوع» ends eight days before the moment, not before the press', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(PRESS);
    const res = await press({ age: 'old', countedAt: COUNTED.toISOString() });
    expect(res.status).toBe(200);
    const asked = JSON.stringify(db.order.findMany.mock.calls[0][0].where);
    expect(asked).toContain(new Date(COUNTED.getTime() - 8 * DAY).toISOString());
    expect(asked).not.toContain(new Date(PRESS.getTime() - 8 * DAY).toISOString());
  });

  it('without a moment: the pile is read at the press, as it always was', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(PRESS);
    const res = await press({ age: 'old' });
    expect(res.status).toBe(200);
    expect(JSON.stringify(db.order.findMany.mock.calls[0][0].where)).toContain(new Date(PRESS.getTime() - 8 * DAY).toISOString());
  });
});
