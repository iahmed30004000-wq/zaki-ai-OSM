import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — ONE EVENT IS ONE LINE OF «سجل الأحداث», AND EACH LINE SAYS ITS OWN FACTS (the owner, 17/12: «صلّح السجل»).
 *
 *  1. An activity copy of an event whose own table is on the same timeline is not drawn a second time: CLAIMED / RELEASED /
 *     TRANSFERRED beside their ownership line, SHIPPING_STATUS_CHANGED beside its status line (same from → to), DELIVERY_ATTEMPT
 *     beside its attempt (same number) — each by the same person, written within a minute of it.
 *  2. A copy whose twin is ABSENT is the only record of its event and stays: no twin at all, a twin by another person, a twin
 *     far in time, other values, or one twin for two copies (it answers for one).
 *  3. The delivery attempt's line names who recorded it (the copy that named her is no longer drawn), and reads its result and a
 *     coded failure reason in words (FAILED, RESCHEDULED, OTHER and CUSTOMER_REFUSED showed as themselves).
 *  4. The lines say what their rows store: a hold — until when (the day, in the app's Arabic date words), why, what became of the
 *     goods, and the batch that lifted it; a loss — why; a duplicate cancel — the order that was kept; a forced outcome — the
 *     statement (its reference, never its id), why, and the pieces.
 *  5. A code with no words never shows raw; a key that means something else on another row shows only on its own actions.
 *
 * Blockers: a line dropped that was the only record; an English code or an id on the page; a customer's name, phone or address
 * in a detail. Nothing is written; the writers are unchanged.
 * ═══════════════════════════════════════════════════════════════════════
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
    courierStatement: { findMany: vi.fn() },
    order: { findUnique: vi.fn() },
    user: { findMany: vi.fn() },
  },
}));
vi.mock('./db', () => ({ db }));

import { orderTimeline } from './order-timeline';

const STATEMENTS = [
  { id: 'st1', companyId: 'c1', storeId: 's1', reference: 'كشف 14/12' },
  { id: 'st-other-store', companyId: 'c1', storeId: 's2', reference: 'كشف متجر تاني' },
];

const T0 = new Date('2026-12-17T10:00:00.000Z');
const later = (ms: number) => new Date(T0.getTime() + ms);

beforeEach(() => {
  vi.clearAllMocks();
  for (const table of [
    db.orderStatusLog, db.orderClaimHistory, db.orderContactAttempt, db.deliveryAttempt, db.courierStatement,
    db.orderNote, db.orderActivity, db.orderChangeRequest, db.orderIssue, db.callLog, db.callHelperReading,
  ]) {
    table.findMany.mockResolvedValue([]);
  }
  db.user.findMany.mockResolvedValue([{ id: 'u1', name: 'سارة' }, { id: 'u2', name: 'ليلى' }]);
  db.order.findUnique.mockResolvedValue({ companyId: 'c1', storeId: 's1' });
  // The statements as the database holds them: the read answers only what its own `where` lets through.
  // (A field the `where` does not name is not filtered on; a field may be a value or `{ in }`.)
  type Filter = string | { in: string[] } | undefined;
  const fits = (value: string, f: Filter) => f === undefined || (typeof f === 'string' ? value === f : f.in.includes(value));
  db.courierStatement.findMany.mockImplementation(async ({ where }: { where: { id: Filter; companyId: Filter; storeId?: Filter } }) =>
    STATEMENTS.filter((st) => fits(st.id, where.id) && fits(st.companyId, where.companyId) && fits(st.storeId, where.storeId)).map(({ id, reference }) => ({ id, reference }))
  );
});

const activity = (action: string, extra: Record<string, unknown> = {}) => ({
  id: `a-${action}`, companyId: 'c1', createdAt: later(150), action, userId: 'u1', previousStatus: null, newStatus: null, metadata: null, ...extra,
});
const claim = (action: string, extra: Record<string, unknown> = {}) => ({
  id: `c-${action}`, companyId: 'c1', createdAt: T0, action, userId: 'u1', reason: 'PULL_NEXT', metadata: null, ...extra,
});

const lines = async () => (await orderTimeline(db as never, 'o1')).map((e) => ({ kind: e.kind, title: e.title, detail: e.detail ?? null, actor: e.actorName ?? null }));

describe('one event, one line — the ownership copies', () => {
  it.each(['CLAIMED', 'RELEASED', 'TRANSFERRED'])('«%s» beside its ownership line by the same person is drawn once, as the ownership line with its reason', async (action) => {
    db.orderClaimHistory.findMany.mockResolvedValue([claim(action, { reason: 'PULL_NEXT' })]);
    db.orderActivity.findMany.mockResolvedValue([activity(action)]);
    const got = await lines();
    expect(got).toHaveLength(1);
    expect(got[0].kind).toBe('OWNERSHIP');
    expect(got[0].detail).toBe('سحب من الطابور');
    expect(got[0].actor).toBe('سارة');
  });

  it.each(['CLAIMED', 'RELEASED', 'TRANSFERRED'])('NEGATIVE: «%s» with no ownership line is the only record — it stays', async (action) => {
    db.orderActivity.findMany.mockResolvedValue([activity(action)]);
    const got = await lines();
    expect(got.map((l) => l.kind)).toEqual(['ACTIVITY']);
    expect(got[0].actor).toBe('سارة');
  });

  it('NEGATIVE: an ownership line in ANOTHER person’s name («نفّذ الاقتراح»: the agent’s line, the presser’s copy) is not its twin — both stay', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([claim('TRANSFERRED', { userId: 'u2', reason: 'توزيع باقتراح الذكاء' })]);
    db.orderActivity.findMany.mockResolvedValue([activity('TRANSFERRED', { userId: 'u1' })]);
    const got = await lines();
    expect(got.map((l) => [l.kind, l.actor])).toEqual([['OWNERSHIP', 'ليلى'], ['ACTIVITY', 'سارة']]);
  });

  it('NEGATIVE: an ownership line far in time (another press) is not its twin', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([claim('CLAIMED')]);
    db.orderActivity.findMany.mockResolvedValue([activity('CLAIMED', { createdAt: later(10 * 60_000) })]);
    expect((await lines()).map((l) => l.kind)).toEqual(['OWNERSHIP', 'ACTIVITY']);
  });

  it('NEGATIVE: another action is not a twin (a CLAIMED line does not swallow a RELEASED copy)', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([claim('CLAIMED')]);
    db.orderActivity.findMany.mockResolvedValue([activity('RELEASED')]);
    expect((await lines()).map((l) => l.kind)).toEqual(['OWNERSHIP', 'ACTIVITY']);
  });

  it('NOT GREEDY: «نفّذ الاقتراح» at t0 (agent’s line, presser’s copy) then his own transfer at t30 — the t0 copy stays, the t30 transfer is one line', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([
      claim('TRANSFERRED', { id: 'ai', createdAt: T0, userId: 'u2', reason: 'توزيع باقتراح الذكاء' }),
      claim('TRANSFERRED', { id: 'hand', createdAt: later(30_000), userId: 'u1', reason: 'نقل يدوي' }),
    ]);
    db.orderActivity.findMany.mockResolvedValue([
      activity('TRANSFERRED', { id: 'ai-copy', createdAt: later(50), userId: 'u1' }),
      activity('TRANSFERRED', { id: 'hand-copy', createdAt: later(30_050), userId: 'u1' }),
    ]);
    const got = await orderTimeline(db as never, 'o1');
    expect(got.map((e) => [e.id, e.actorName])).toEqual([
      ['cl_ai', 'ليلى'],
      ['ac_ai-copy', 'سارة'],
      ['cl_hand', 'سارة'],
    ]);
  });

  it('one answer whatever order the rows arrive in (the pairing reads gaps, not the reading order)', async () => {
    const claims = [claim('CLAIMED', { id: 'k1', createdAt: T0 }), claim('CLAIMED', { id: 'k2', createdAt: later(40_000) })];
    const copies = [activity('CLAIMED', { id: 'x', createdAt: later(39_000) }), activity('CLAIMED', { id: 'y', createdAt: later(41_000) })];
    db.orderClaimHistory.findMany.mockResolvedValue(claims);
    db.orderActivity.findMany.mockResolvedValue(copies);
    const forward = (await orderTimeline(db as never, 'o1')).map((e) => e.id);
    db.orderClaimHistory.findMany.mockResolvedValue([...claims].reverse());
    db.orderActivity.findMany.mockResolvedValue([...copies].reverse());
    const backward = (await orderTimeline(db as never, 'o1')).map((e) => e.id);
    expect(forward).toEqual(backward);
    // x (39 s) is 1 s from k2 and 39 s from k1; y is 1 s from k2 and 41 s from k1: k2 pairs with x (the earlier pair), y with k1.
    expect(forward).toEqual(['cl_k1', 'cl_k2']);
  });

  it('one twin answers for ONE copy: two copies and one ownership line leave one copy on the page', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([claim('CLAIMED')]);
    db.orderActivity.findMany.mockResolvedValue([activity('CLAIMED', { id: '1', createdAt: later(100) }), activity('CLAIMED', { id: '2', createdAt: later(20_000) })]);
    const got = await orderTimeline(db as never, 'o1');
    expect(got.map((e) => e.id)).toEqual(['cl_c-CLAIMED', 'ac_2']);
  });

  it('a claim, a release and a claim again within a minute: each copy pairs with its own line, nothing left over', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([
      claim('CLAIMED', { id: 'k1', createdAt: T0 }),
      claim('RELEASED', { id: 'k2', createdAt: later(20_000), reason: null }),
      claim('CLAIMED', { id: 'k3', createdAt: later(40_000) }),
    ]);
    db.orderActivity.findMany.mockResolvedValue([
      activity('CLAIMED', { id: '1', createdAt: later(50) }),
      activity('RELEASED', { id: '2', createdAt: later(20_050) }),
      activity('CLAIMED', { id: '3', createdAt: later(40_050) }),
    ]);
    expect((await lines()).map((l) => l.kind)).toEqual(['OWNERSHIP', 'OWNERSHIP', 'OWNERSHIP']);
  });
});

describe('one event, one line — the shipping move and the delivery attempt', () => {
  const shipLog = (from: string, to: string, extra: Record<string, unknown> = {}) => ({
    id: 's1', createdAt: T0, statusType: 'SHIPPING', previousValue: from, newValue: to, changedById: 'u1', note: 'خرجت الدفعة BATCH-0003 للتوصيل', ...extra,
  });

  it('a shipping move is drawn once: the status line, with its note', async () => {
    db.orderStatusLog.findMany.mockResolvedValue([shipLog('SHIPPED', 'OUT_FOR_DELIVERY')]);
    db.orderActivity.findMany.mockResolvedValue([activity('SHIPPING_STATUS_CHANGED', { previousStatus: 'SHIPPED', newStatus: 'OUT_FOR_DELIVERY', metadata: JSON.stringify({ by: 'سارة', role: 'ADMIN', provider: 'p1', note: null }) })]);
    const got = await lines();
    expect(got.map((l) => l.kind)).toEqual(['STATUS']);
  });

  it('NEGATIVE: a move with no status line, a status line of other values, or one by another person — the copy stays', async () => {
    const copy = activity('SHIPPING_STATUS_CHANGED', { previousStatus: 'SHIPPED', newStatus: 'OUT_FOR_DELIVERY' });
    db.orderActivity.findMany.mockResolvedValue([copy]);
    expect((await lines()).map((l) => l.kind)).toEqual(['ACTIVITY']);

    db.orderStatusLog.findMany.mockResolvedValue([shipLog('SHIPPED', 'DELIVERED')]);
    expect((await lines()).map((l) => l.kind)).toEqual(['STATUS', 'ACTIVITY']);

    db.orderStatusLog.findMany.mockResolvedValue([shipLog('SHIPPED', 'OUT_FOR_DELIVERY', { changedById: 'u2' })]);
    expect((await lines()).map((l) => l.kind)).toEqual(['STATUS', 'ACTIVITY']);

    // A CONFIRMATION line of the same values is not a shipping move.
    db.orderStatusLog.findMany.mockResolvedValue([shipLog('SHIPPED', 'OUT_FOR_DELIVERY', { statusType: 'CONFIRMATION' })]);
    expect((await lines()).map((l) => l.kind)).toEqual(['STATUS', 'ACTIVITY']);
  });

  const attempt = (n: number, extra: Record<string, unknown> = {}) => ({
    id: `d${n}`, createdAt: T0, attemptNumber: n, result: 'FAILED', failureReason: 'الزبون ما رد', note: null, deliveryAgentId: 'u1', ...extra,
  });

  it('a delivery attempt is drawn once: the attempt line, naming who recorded it', async () => {
    db.deliveryAttempt.findMany.mockResolvedValue([attempt(2)]);
    db.orderActivity.findMany.mockResolvedValue([activity('DELIVERY_ATTEMPT', { metadata: JSON.stringify({ attemptNumber: 2, result: 'FAILED', failureReason: 'الزبون ما رد', by: 'سارة', provider: null }) })]);
    const got = await lines();
    expect(got).toHaveLength(1);
    expect(got[0].kind).toBe('DELIVERY');
    expect(got[0].detail).toBe('الزبون ما رد');
    expect(got[0].actor).toBe('سارة');
  });

  it('NEGATIVE: an attempt copy with no attempt, another number, or unreadable metadata stays', async () => {
    const meta = (n: number) => JSON.stringify({ attemptNumber: n, result: 'FAILED', by: 'سارة' });
    db.orderActivity.findMany.mockResolvedValue([activity('DELIVERY_ATTEMPT', { metadata: meta(2) })]);
    expect((await lines()).map((l) => l.kind)).toEqual(['ACTIVITY']);

    db.deliveryAttempt.findMany.mockResolvedValue([attempt(1)]);
    expect((await lines()).map((l) => l.kind)).toEqual(['DELIVERY', 'ACTIVITY']);

    db.deliveryAttempt.findMany.mockResolvedValue([attempt(2)]);
    db.orderActivity.findMany.mockResolvedValue([activity('DELIVERY_ATTEMPT', { metadata: '{not json' })]);
    expect((await lines()).map((l) => l.kind)).toEqual(['DELIVERY', 'ACTIVITY']);
  });

  it('the attempt line — now the only line — reads its result and a coded reason in words, never the code', async () => {
    db.deliveryAttempt.findMany.mockResolvedValue([
      attempt(1, { result: 'FAILED', failureReason: 'CUSTOMER_REFUSED' }),
      attempt(2, { result: 'RESCHEDULED', failureReason: null, note: 'بكرا الصبح' }),
      attempt(3, { result: 'OTHER', failureReason: null, note: null }),
      attempt(4, { result: 'DELIVERED', failureReason: null, note: null }),
    ]);
    const got = await lines();
    expect(got.map((l) => [l.title, l.detail])).toEqual([
      ['محاولة توصيل 1 — فشل', 'العميل رفض'],
      ['محاولة توصيل 2 — أُعيدت جدولته', 'بكرا الصبح'],
      ['محاولة توصيل 3 — أخرى', null],
      ['محاولة توصيل 4 — مسلَّم', null],
    ]);
  });

  it('NEGATIVE: a result nobody wrote words for is left out of the title, never shown raw', async () => {
    db.deliveryAttempt.findMany.mockResolvedValue([attempt(1, { result: 'SOMETHING_NEW', failureReason: null })]);
    const [line] = await lines();
    expect(line.title).toBe('محاولة توصيل 1');
  });

  it('an attempt nobody pressed (no person on it) names nobody', async () => {
    db.deliveryAttempt.findMany.mockResolvedValue([attempt(1, { deliveryAgentId: null })]);
    const [line] = await lines();
    expect(line.actor).toBeNull();
  });

  it('STATUS_CHANGED is still never a line of its own', async () => {
    db.orderActivity.findMany.mockResolvedValue([activity('STATUS_CHANGED')]);
    expect(await lines()).toEqual([]);
  });
});

describe('each line says its own facts', () => {
  const detailOf = async (action: string, metadata: Record<string, unknown>) => {
    db.orderActivity.findMany.mockResolvedValue([activity(action, { metadata: JSON.stringify(metadata) })]);
    const [line] = await lines();
    return line.detail;
  };

  it('a hold: until which day, why, and what became of the goods', async () => {
    expect(await detailOf('SHIP_HOLD_SET', { until: '2026-12-20T00:00:00.000Z', reason: 'الزبون مسافر', stock: 'RELEASED' }))
      .toBe('موقوف لحد: 20 ديسمبر 2026 · السبب: الزبون مسافر · البضاعة: انفكّ حجزها ورجعت للبيع');
  });

  it('a hold from the trolley: its goods kept, and that it left the batch', async () => {
    expect(await detailOf('SHIP_HOLD_SET', { until: '2026-12-31T21:00:00.000Z', reason: null, stock: 'KEPT', fromTrolley: true }))
      .toBe('موقوف لحد: 31 ديسمبر 2026 · البضاعة: بقيت على حالها · أُخرج من الدفعة: نعم');
  });

  it('a hold lifted by «أرجِعه»: its goods taken again', async () => {
    expect(await detailOf('SHIP_HOLD_RELEASED', { until: null, reason: null, stock: 'RESERVED_AGAIN' })).toBe('البضاعة: انحجزت من جديد للطلب');
  });

  it('a hold lifted by the batch: the batch it went into, and the hold it ended', async () => {
    expect(await detailOf('SHIP_HOLD_RELEASED', { until: null, reason: null, stock: 'KEPT', intoBatch: 'BATCH-0007', heldUntil: '2026-12-20T00:00:00.000Z', heldReason: 'طلب الزبون' }))
      .toBe('البضاعة: بقيت على حالها · دخل الدفعة: BATCH-0007 · كان موقوف لحد: 20 ديسمبر 2026 · سبب الإيقاف: طلب الزبون');
  });

  it('a loss: why — and not the courier, the barcode or the money it also stores', async () => {
    expect(await detailOf('WRITTEN_OFF_AS_LOSS', { reason: 'الطرد ضاع عند الشركة', courier: 'شركة', barcode: '123456', replacement: null, amount: 25, expectedQty: 2 }))
      .toBe('السبب: الطرد ضاع عند الشركة');
  });

  it('a duplicate cancelled: the order that was kept, by its number — never its id', async () => {
    const detail = await detailOf('DUPLICATE_CANCELLED', { keepId: 'uuid-keep-1', keepOrderNumber: 'ORD-2026-1700', verdict: 'KEEP_OLDEST', ruleIds: ['dup-a'] });
    // 18/12 («ذيول السجل»): and the verdict that cancelled it, in the owner's words.
    expect(detail).toBe('الطلب الباقي: ORD-2026-1700 · القرار: أبقي الأقدم وألغي الباقي');
  });

  it('a forced outcome: the statement by its reference, why, and the pieces — not its id, the fee or the money', async () => {
    const detail = await detailOf('MATCHING_FORCED_OUTCOME', {
      kind: 'REFUSE', statementId: 'st1', reason: 'الزبون رفض على الباب', fee: 3, receivedAmount: 0, deliveredUnits: 0, returnedUnits: 2, matchingClosed: false, moneyKept: false,
    });
    expect(detail).toBe('الكشف: كشف 14/12 · السبب: الزبون رفض على الباب · القطع المسلّمة: 0 · القطع الراجعة: 2');
    expect(db.courierStatement.findMany).toHaveBeenCalledTimes(1);
    expect(db.courierStatement.findMany).toHaveBeenCalledWith({ where: { id: { in: ['st1'] }, companyId: 'c1', storeId: 's1' }, select: { id: true, reference: true } });
  });

  it('NEGATIVE: a statement of ANOTHER store of the same company does not print its reference (nor its id)', async () => {
    const detail = await detailOf('MATCHING_FORCED_OUTCOME', { kind: 'REFUSE', statementId: 'st-other-store', reason: 'رفض', deliveredUnits: 0, returnedUnits: 1 });
    expect(detail).toBe('السبب: رفض · القطع المسلّمة: 0 · القطع الراجعة: 1');
    expect(detail).not.toContain('متجر تاني');
    expect(detail).not.toContain('st-other-store');
  });

  it('NEGATIVE: a statement that cannot be read shows no statement — never its id', async () => {
    const detail = await detailOf('MATCHING_FORCED_OUTCOME', { kind: 'PARTIAL', statementId: 'st-gone', reason: 'سلّم قطعة', deliveredUnits: 1, returnedUnits: 1 });
    expect(detail).toBe('السبب: سلّم قطعة · القطع المسلّمة: 1 · القطع الراجعة: 1');
    expect(detail).not.toContain('st-gone');
  });

  it('NEGATIVE: no forced outcome on the order — the statements are not read at all', async () => {
    await detailOf('SHIP_HOLD_SET', { stock: 'KEPT' });
    expect(db.courierStatement.findMany).not.toHaveBeenCalled();
    expect(db.order.findUnique).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a goods code with no words, or a day that is not a date, shows nothing — never the code or the text', async () => {
    expect(await detailOf('SHIP_HOLD_SET', { until: 'soon', reason: 'سبب', stock: 'SOMETHING_NEW' })).toBe('السبب: سبب');
  });

  it('NEGATIVE: the same keys on other rows mean other things and are not shown there', async () => {
    // The take-backs store `stock: 'NONE'` and a reason the internal note beside already carries; the intake filter and the
    // variants store a CODE under `reason`; the tracking acknowledgment stores a `kind`.
    expect(await detailOf('RETURN_UNDONE', { reason: 'غلط', stock: 'NONE' })).toBeNull();
    expect(await detailOf('INTAKE_SUSPECT_NUMBER', { reason: 'SHAPE' })).toBeNull();
    expect(await detailOf('VARIANTS_NOT_CHOSEN', { reason: 'LINES_EDITED' })).toBeNull();
    expect(await detailOf('TRACKING_ALERT_ACKNOWLEDGED', { kind: 'STUCK', until: '2026-12-20T00:00:00.000Z' })).toBeNull();
    expect(await detailOf('CLAIMED', { claimedBy: 'سارة', keepOrderNumber: 'ORD-1', statementId: 'st1', heldReason: 'x' })).toBeNull();
  });
});
