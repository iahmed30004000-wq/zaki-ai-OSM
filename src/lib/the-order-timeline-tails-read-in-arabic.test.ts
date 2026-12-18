import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE TAILS OF «صلّح السجل» (the owner, 18/12) — DISPLAY ONLY. Nothing is written, no door changes, no figure moves: the
 * timeline reads rows that are already stored, and says what they already carry.
 *
 *   1. a transfer line says WHOM the order went to;
 *   2. a reason a person typed for an undo, a correction or an edit shows on the line that records it;
 *   3. a reason that is a code nobody wrote words for is left out, never printed in English;
 *   4. the status line of «دخلت الدفعة» says «دفعة 12», not `batch 12`;
 *   5. the duplicates rule's decision and its cancel say the verdict in words, and the twins by number;
 *   6. the call-back that moved onto the kept order says WHEN, in the order's country hour.
 */

const { db } = vi.hoisted(() => ({
  db: {
    orderStatusLog: { findMany: vi.fn() },
    orderClaimHistory: { findMany: vi.fn() },
    orderContactAttempt: { findMany: vi.fn() },
    callLog: { findMany: vi.fn() },
    callHelperReading: { findMany: vi.fn() },
    deliveryAttempt: { findMany: vi.fn() },
    orderNote: { findMany: vi.fn() },
    orderActivity: { findMany: vi.fn() },
    orderChangeRequest: { findMany: vi.fn() },
    orderIssue: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
    order: { findUnique: vi.fn() },
  },
}));
vi.mock('./db', () => ({ db }));

import { orderTimeline } from './order-timeline';

const AT = new Date('2026-12-18T10:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  for (const table of [
    db.orderStatusLog, db.orderClaimHistory, db.orderContactAttempt, db.deliveryAttempt,
    db.orderNote, db.orderActivity, db.orderChangeRequest, db.orderIssue, db.callLog, db.callHelperReading,
  ]) {
    table.findMany.mockResolvedValue([]);
  }
  db.user.findMany.mockResolvedValue([{ id: 'u1', name: 'سارة' }, { id: 'u2', name: 'هند' }]);
  db.order.findUnique.mockResolvedValue({ country: { timezone: 'Asia/Amman' } });
});

const claim = (over: Record<string, unknown>) => ({ id: 'c1', createdAt: AT, action: 'TRANSFERRED', userId: 'u1', reason: null, metadata: null, ...over });
const activity = (action: string, metadata: unknown) => ({ id: 'a1', createdAt: AT, action, userId: 'u1', metadata: JSON.stringify(metadata) });
const detailsOf = async () => (await orderTimeline(db as never, 'o1')).map((e) => e.detail);

describe('1 · a transfer line says whom the order went to', () => {
  it('«إلى <name>» then the reason the person typed', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([claim({ reason: 'الموظفة بالإجازة', metadata: JSON.stringify({ newOwner: 'u2', performedBy: 'u1' }) })]);
    expect(await detailsOf()).toEqual(['إلى هند — الموظفة بالإجازة']);
  });

  it('with no reason, only whom', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([claim({ metadata: JSON.stringify({ newOwner: 'u2' }) })]);
    expect(await detailsOf()).toEqual(['إلى هند']);
  });

  it('NEGATIVE: a target nobody can name (a deleted account), no metadata, or metadata that is not JSON says nothing of it — the reason stays', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([
      claim({ id: 'c1', reason: 'سبب', metadata: JSON.stringify({ newOwner: 'gone' }) }),
      claim({ id: 'c2', reason: 'سبب', metadata: null }),
      claim({ id: 'c3', reason: 'سبب', metadata: 'not json' }),
    ]);
    expect(await detailsOf()).toEqual(['سبب', 'سبب', 'سبب']);
  });

  it('NEGATIVE: another action never gets «إلى»', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([claim({ action: 'RELEASED', reason: 'MANUAL', metadata: JSON.stringify({ newOwner: 'u2' }) })]);
    expect((await detailsOf())[0] ?? '').not.toContain('إلى');
  });
});

describe('3 · a code nobody wrote words for never reaches the line in English', () => {
  it('an unknown CODE is left out; a typed sentence and a known code keep their words', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([
      claim({ id: 'c1', action: 'RELEASED', reason: 'SOME_NEW_CODE', metadata: null }),
      claim({ id: 'c2', action: 'RELEASED', reason: 'نقلتها لأن الزبون طلب موظفة تانية', metadata: null }),
      claim({ id: 'c3', action: 'CLAIMED', reason: 'PULL_NEXT', metadata: null }),
      claim({ id: 'c4', action: 'RELEASED', reason: 'please call him back', metadata: null }),
    ]);
    expect(await detailsOf()).toEqual([null, 'نقلتها لأن الزبون طلب موظفة تانية', 'سحب من الطابور', 'please call him back']);
  });
});

describe('4 · the batch line says «دفعة»', () => {
  const log = (note: string | null) => ({ id: 's1', createdAt: AT, statusType: 'SHIPPING', previousValue: 'PENDING', newValue: 'READY_FOR_PICKUP', changedById: 'u1', note });

  it('`batch 12` reads «دفعة 12»', async () => {
    db.orderStatusLog.findMany.mockResolvedValue([log('batch 12')]);
    expect(await detailsOf()).toEqual(['دفعة 12']);
  });

  it('NEGATIVE: any other note is shown as it was written', async () => {
    db.orderStatusLog.findMany.mockResolvedValue([log('تم تسليم الطرد للمندوب'), log('the batch 12 left'), log(null)]);
    expect(await detailsOf()).toEqual(['تم تسليم الطرد للمندوب', 'the batch 12 left', null]);
  });
});

describe('2 · the reason a person typed shows where nothing else on the order carries it', () => {
  it.each(['DELIVERY_INCLUDED_CHANGED', 'ORDER_UPDATED'])('«%s» shows «السبب: …»', async (action) => {
    db.orderActivity.findMany.mockResolvedValue([activity(action, { reason: 'الزبون طلب تغيير', stock: 'KEPT' })]);
    expect(await detailsOf()).toEqual(['السبب: الزبون طلب تغيير']);
  });

  it.each(['DELIVERY_UNDONE', 'RETURN_UNDONE', 'LEGACY_CLOSE_TAKEN_BACK', 'RETURN_RECEIPT_CORRECTED'])(
    'NEGATIVE: «%s» does not repeat the reason its internal note beside already carries',
    async (action) => {
      db.orderActivity.findMany.mockResolvedValue([activity(action, { reason: 'سجّلناها بالغلط' })]);
      expect(await detailsOf()).toEqual([null]);
    }
  );

  it('NEGATIVE: no reason, no sentence — and the old ORDER_UPDATED line keeps what it showed', async () => {
    db.orderActivity.findMany.mockResolvedValue([
      activity('ORDER_UPDATED', { updatedBy: 'سارة', fields: ['customerName'] }),
      activity('DELIVERY_INCLUDED_CHANGED', { from: false, to: true }),
    ]);
    expect(await detailsOf()).toEqual(['عدّله: سارة · الحقول: اسم العميل', null]);
  });
});

describe('5 · the duplicates decision says its verdict and its twins by number', () => {
  it('the decision: the verdict in the owner’s words and the twins’ numbers — no id, no customer', async () => {
    db.orderActivity.findMany.mockResolvedValue([
      activity('DUPLICATE_DECISION', {
        door: 'PUBLIC_ORDER', verdict: 'KEEP_OLDEST', executable: true, ruleIds: ['default-dup-b'], windowHours: 24,
        twins: [{ id: 'secret-id-1', orderNumber: 'SY1-2026-0101' }, { id: 'secret-id-2', orderNumber: 'SY1-2026-0102' }],
        plan: { cancel: ['secret-id-2'] },
      }),
    ]);
    const [detail] = await detailsOf();
    expect(detail).toBe('القرار: أبقي الأقدم وألغي الباقي · التوأم: SY1-2026-0101، SY1-2026-0102');
    expect(detail).not.toContain('secret-id');
    expect(detail).not.toContain('[object');
  });

  it('the cancel: the same words, beside the kept order', async () => {
    db.orderActivity.findMany.mockResolvedValue([activity('DUPLICATE_CANCELLED', { keepId: 'k', keepOrderNumber: 'SY1-2026-0100', verdict: 'CANCEL_NEW', ruleIds: ['x'] })]);
    expect(await detailsOf()).toEqual(['الطلب الباقي: SY1-2026-0100 · القرار: ألغي الجديد']);
  });

  it('NEGATIVE: a verdict nobody wrote words for is never printed', async () => {
    db.orderActivity.findMany.mockResolvedValue([activity('DUPLICATE_DECISION', { verdict: 'A_VERDICT_OF_TOMORROW', twins: [] })]);
    expect(await detailsOf()).toEqual([null]);
  });

  it('the confirmed-twin acknowledgement still reads its list of numbers', async () => {
    db.orderActivity.findMany.mockResolvedValue([activity('TWIN_CONFIRM_ACKNOWLEDGED', { twins: ['SY1-2026-0090'] })]);
    const [detail] = await detailsOf();
    expect(detail ?? '').toContain('SY1-2026-0090');
  });
});

describe('6 · the call-back moved onto the kept order says when — in the order’s country hour', () => {
  const noted = (promisedAt: unknown) => activity('DUPLICATE_CALLBACK_NOTED', { promisedAt, fromOrderNumbers: ['SY1-2026-0101'] });

  it('09:00 UTC is 12:00 in Amman, in words, and the numbers of the orders it came from', async () => {
    db.orderActivity.findMany.mockResolvedValue([noted(['2026-12-20T09:00:00.000Z', '2026-12-21T06:30:00.000Z'])]);
    const [detail] = await detailsOf();
    expect(detail).toContain('12:00');
    expect(detail).toContain('09:30');
    expect(detail).toContain('من الطلبات: SY1-2026-0101');
    expect(detail).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(db.order.findUnique).toHaveBeenCalledTimes(1);
  });

  it('NEGATIVE: no country zone falls back to the server’s clock — never to the stored ISO text; a value that is not a date shows nothing', async () => {
    db.order.findUnique.mockResolvedValue({ country: null });
    db.orderActivity.findMany.mockResolvedValue([noted(['2026-12-20T09:00:00.000Z'])]);
    expect((await detailsOf())[0]).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    db.orderActivity.findMany.mockResolvedValue([noted(['not a date'])]);
    expect(await detailsOf()).toEqual(['من الطلبات: SY1-2026-0101']);
  });

  it('no call-back line, no extra read', async () => {
    db.orderActivity.findMany.mockResolvedValue([activity('ORDER_UPDATED', { reason: 'x' })]);
    await detailsOf();
    expect(db.order.findUnique).not.toHaveBeenCalled();
  });
});
