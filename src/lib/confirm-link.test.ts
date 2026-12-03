import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «رابط التأكيد» — WHAT ONE TAP DOES (2/12).
 *
 *   · «أكّد» confirms through the confirmation's own steps (the twin guard, the version-guarded write, the reservation, the
 *     status log, the contact line, the audit, `order.confirmed`) — and a second tap writes nothing;
 *   · «مش أنا» cancels nothing and blocks nobody: one line, one flag;
 *   · «بدي عدّل» keeps his words as a note;
 *   · any accepted tap stamps «الرقم شغّال»;
 *   · a closed order changes nothing; a stranger's token reads nothing.
 * The database is a fake that records every write; no message is sent anywhere.
 */

const h = vi.hoisted(() => {
  const db = {
    order: { findFirst: vi.fn(), updateMany: vi.fn() },
    orderActivity: { create: vi.fn() },
    orderNote: { create: vi.fn() },
    orderStatusLog: { create: vi.fn() },
    customer: { updateMany: vi.fn() },
    $transaction: vi.fn(),
  };
  return {
    db,
    guard: vi.fn(),
    reserve: vi.fn(),
    attempt: vi.fn(),
    audit: vi.fn(),
    event: vi.fn(),
    conversions: vi.fn(),
    notify: vi.fn(),
    winback: vi.fn(),
    blockPhone: vi.fn(),
    endOrder: vi.fn(),
  };
});

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/confirmed-twin', async (orig) => ({
  ...(await orig<typeof import('./confirmed-twin')>()),
  guardConfirmAgainstTwins: (...a: unknown[]) => h.guard(...a),
}));
vi.mock('@/lib/reservation', () => ({ reserveOrderLines: (...a: unknown[]) => h.reserve(...a) }));
vi.mock('@/lib/v1/landing-chat', () => ({
  bookkeepingActor: async () => ({ id: 'admin-1', role: 'COMPANY_ADMIN' }),
  recordAttempt: (...a: unknown[]) => h.attempt(...a),
  resolvesFollowUp: () => ({}),
}));
vi.mock('@/lib/winback-confirm-guard', () => ({ winbackRulesFor: (...a: unknown[]) => h.winback(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.audit(...a) }));
vi.mock('@/lib/apps/events', () => ({ emitAppEvent: (...a: unknown[]) => h.event(...a) }));
vi.mock('@/lib/conversions/emit', () => ({ queueConversions: (...a: unknown[]) => h.conversions(...a) }));
vi.mock('@/lib/notify', () => ({ notify: (...a: unknown[]) => h.notify(...a) }));
// Never reached — held here so a future edit that reaches for them is caught by the assertions below.
vi.mock('@/lib/blacklist', () => ({ blockPhone: (...a: unknown[]) => h.blockPhone(...a), AlreadyBlocked: class {} }));
vi.mock('@/lib/order-cancel', () => ({ endOrder: (...a: unknown[]) => h.endOrder(...a) }));

import { answerConfirmLink, LINK_ACTION, NOT_MINE_WORDS, readConfirmLink } from './confirm-link';
import { confirmLinkToken } from './confirm-link-token';

const ID = '0f8c1b2a-1111-4222-8333-444455556666';
const NOW = new Date('2026-12-02T10:00:00.000Z');
const TOKEN = confirmLinkToken(ID, NOW).token;

function row(over: Record<string, unknown> = {}) {
  return {
    id: ID,
    companyId: 'co-1',
    orderNumber: 'SY-0042',
    version: 3,
    confirmationStatus: 'NEW',
    shippingStatus: 'NOT_READY',
    shippingBatchId: null,
    trackingNumber: null,
    labelPrintedAt: null,
    currency: 'SYP',
    totalAmount: 250000,
    productId: 'p-1',
    storeId: 's-1',
    countryId: 'c-1',
    customerId: 'cu-1',
    replacesOrderId: null,
    regionId: 'r-1',
    confirmedAt: null,
    nextFollowUpAt: null,
    followUpStatus: null,
    moderatorId: 'mod-1',
    claimedById: 'agent-1',
    winbackTerms: null,
    confirmLinkAnswer: null,
    confirmLinkAnsweredAt: null,
    confirmLinkNote: null,
    region: { name: 'دمشق' },
    store: { name: 'متجر زاكي' },
    country: { minorUnit: 0, allowNegativeStock: false },
    product: { variantOptions: null },
    customer: { fullName: 'سارة الأحمد', phoneWorkingAt: null },
    items: [{ productId: 'p-1', productName: 'كريم الشعر', quantity: 2, freeQuantity: 1, variantSummary: null }],
    ...over,
  };
}

/** Every write the fake database saw, in order. */
function writes() {
  return [
    ...h.db.order.updateMany.mock.calls.map((c) => ['order.updateMany', c[0]]),
    ...h.db.orderActivity.create.mock.calls.map((c) => ['orderActivity.create', c[0]]),
    ...h.db.orderNote.create.mock.calls.map((c) => ['orderNote.create', c[0]]),
    ...h.db.orderStatusLog.create.mock.calls.map((c) => ['orderStatusLog.create', c[0]]),
    ...h.db.customer.updateMany.mock.calls.map((c) => ['customer.updateMany', c[0]]),
  ];
}

beforeEach(() => {
  vi.clearAllMocks();
  h.db.order.findFirst.mockResolvedValue(row());
  h.db.order.updateMany.mockResolvedValue({ count: 1 });
  h.db.customer.updateMany.mockResolvedValue({ count: 1 });
  h.db.$transaction.mockImplementation(async (fn: (tx: typeof h.db) => unknown) => fn(h.db));
  h.guard.mockResolvedValue([]);
  h.winback.mockResolvedValue(null);
});

describe('«أكّد الطلب» — through the confirmation\'s own steps', () => {
  it('confirms: twin guard, the version-guarded write, reservation, status log, contact line, audit, the event', async () => {
    const r = await answerConfirmLink(TOKEN, { answer: 'CONFIRM' }, NOW);
    expect(r).toEqual({ ok: true, orderId: ID, outcome: 'CONFIRMED' });

    expect(h.guard).toHaveBeenCalledTimes(1);
    const [write] = h.db.order.updateMany.mock.calls[0];
    expect(write.where).toEqual({ id: ID, companyId: 'co-1', version: 3, confirmLinkAnswer: null });
    expect(write.data).toMatchObject({
      confirmationStatus: 'CONFIRMED',
      status: 'CONFIRMED',
      confirmedById: null,
      version: { increment: 1 },
      confirmLinkAnswer: 'CONFIRMED',
      confirmLinkAnsweredAt: NOW,
    });
    expect(h.reserve).toHaveBeenCalledWith(h.db, ID, { allowNegativeStock: false });
    expect(h.db.orderStatusLog.create.mock.calls[0][0].data).toMatchObject({ previousValue: 'NEW', newValue: 'CONFIRMED', changedById: 'admin-1' });
    expect(h.attempt.mock.calls[0][1]).toMatchObject({ orderId: ID, result: 'CONFIRMED' });
    expect(h.db.orderActivity.create.mock.calls.map((c) => c[0].data.action)).toEqual(['STATUS_CHANGED', LINK_ACTION.CONFIRMED]);
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'ORDER_CONFIRMED', entityId: ID, userId: null }));
    expect(h.event).toHaveBeenCalledWith('co-1', 'order.confirmed', expect.objectContaining({ orderId: ID, confirmationStatus: 'CONFIRMED' }));
    // «الرقم شغّال».
    expect(h.db.customer.updateMany).toHaveBeenCalledWith({ where: { id: 'cu-1', companyId: 'co-1' }, data: { phoneWorkingAt: NOW } });
  });

  it('IDEMPOTENT: the second tap reads the first answer back and writes, reserves and announces nothing', async () => {
    h.db.order.findFirst.mockResolvedValue(row({ confirmationStatus: 'CONFIRMED', confirmLinkAnswer: 'CONFIRMED', confirmLinkAnsweredAt: NOW }));
    const r = await answerConfirmLink(TOKEN, { answer: 'CONFIRM' }, NOW);
    expect(r).toEqual({ ok: true, orderId: ID, outcome: 'ALREADY' });
    expect(writes()).toEqual([]);
    expect(h.reserve).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
    expect(h.event).not.toHaveBeenCalled();
  });

  it('IDEMPOTENT: two taps racing — the one that finds the answer already written records nothing more', async () => {
    h.db.order.updateMany.mockResolvedValueOnce({ count: 0 });
    h.db.order.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce(row({ confirmLinkAnswer: 'CONFIRMED', confirmLinkAnsweredAt: NOW }));
    const r = await answerConfirmLink(TOKEN, { answer: 'CONFIRM' }, NOW);
    expect(r).toMatchObject({ outcome: 'ALREADY' });
    expect(h.reserve).not.toHaveBeenCalled();
    expect(h.event).not.toHaveBeenCalled();
  });

  it('an order the team already confirmed: «أكّد» changes nothing', async () => {
    h.db.order.findFirst.mockResolvedValue(row({ confirmationStatus: 'CONFIRMED' }));
    expect(await answerConfirmLink(TOKEN, { answer: 'CONFIRM' }, NOW)).toMatchObject({ outcome: 'ALREADY_CONFIRMED' });
    expect(writes()).toEqual([]);
  });

  it('NEGATIVE: a cancelled order, or one on a shipment, is CLOSED — nothing written', async () => {
    for (const over of [{ confirmationStatus: 'CANCELLED' }, { confirmationStatus: 'CONFIRMED', shippingBatchId: 'b-1' }, { shippingStatus: 'SHIPPED' }]) {
      h.db.order.findFirst.mockResolvedValue(row(over));
      for (const answer of ['CONFIRM', 'CHANGE', 'NOT_MINE'] as const) {
        expect(await answerConfirmLink(TOKEN, { answer, note: 'x' }, NOW)).toMatchObject({ outcome: 'CLOSED' });
      }
    }
    expect(writes()).toEqual([]);
  });

  it('a yes a person must finish (no governorate) is recorded as held — and confirms nothing', async () => {
    h.db.order.findFirst.mockResolvedValue(row({ regionId: null }));
    expect(await answerConfirmLink(TOKEN, { answer: 'CONFIRM' }, NOW)).toMatchObject({ outcome: 'CONFIRM_HELD' });
    const [write] = h.db.order.updateMany.mock.calls[0];
    expect(write.data).toEqual({ confirmLinkAnswer: 'CONFIRM_HELD', confirmLinkAnsweredAt: NOW, confirmLinkNote: expect.stringContaining('المحافظة') });
    expect(write.data.confirmationStatus).toBeUndefined();
    expect(h.reserve).not.toHaveBeenCalled();
    expect(h.db.orderActivity.create.mock.calls[0][0].data.action).toBe(LINK_ACTION.HELD);
  });

  it('a confirmed twin for the same customer is a person\'s question: held, not confirmed', async () => {
    const { TwinConfirmedRefusal } = await import('./confirmed-twin');
    h.guard.mockRejectedValueOnce(new TwinConfirmedRefusal([]));
    expect(await answerConfirmLink(TOKEN, { answer: 'CONFIRM' }, NOW)).toMatchObject({ outcome: 'CONFIRM_HELD' });
    expect(h.reserve).not.toHaveBeenCalled();
  });
});

describe('«مش أنا» — no cancel, no blacklist', () => {
  it('records the line and the flag, and leaves the order\'s status alone', async () => {
    const r = await answerConfirmLink(TOKEN, { answer: 'NOT_MINE' }, NOW);
    expect(r).toMatchObject({ outcome: 'NOT_MINE' });
    const [write] = h.db.order.updateMany.mock.calls[0];
    expect(write.where).toEqual({ id: ID, companyId: 'co-1', confirmLinkAnswer: null });
    expect(write.data).toEqual({ confirmLinkAnswer: 'NOT_MINE', confirmLinkAnsweredAt: NOW, confirmLinkNote: null });
    expect(h.db.orderActivity.create.mock.calls[0][0].data.action).toBe(LINK_ACTION.NOT_MINE);
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'CONFIRM_LINK_ANSWERED', newData: expect.objectContaining({ answer: 'NOT_MINE' }) }));
    expect(h.notify.mock.calls[0][0].message).toContain(NOT_MINE_WORDS);

    expect(h.endOrder).not.toHaveBeenCalled();
    expect(h.blockPhone).not.toHaveBeenCalled();
    expect(h.reserve).not.toHaveBeenCalled();
    expect(h.db.orderStatusLog.create).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the door cannot reach a cancel or a block at all — neither helper is imported', () => {
    const src = readFileSync(path.join(__dirname, 'confirm-link.ts'), 'utf8');
    expect(src).not.toMatch(/from '\.\/blacklist'|from '@\/lib\/blacklist'|blockPhone\(/);
    expect(src).not.toMatch(/from '\.\/order-cancel'|endOrder\(/);
  });
});

describe('«بدي عدّل» — his words are kept', () => {
  it('records the answer with his note, a customer note on the order, and the history line', async () => {
    const r = await answerConfirmLink(TOKEN, { answer: 'CHANGE', note: '  بدي غيّر العنوان لحمص  ' }, NOW);
    expect(r).toMatchObject({ outcome: 'CHANGE' });
    expect(h.db.order.updateMany.mock.calls[0][0].data).toEqual({ confirmLinkAnswer: 'CHANGE', confirmLinkAnsweredAt: NOW, confirmLinkNote: 'بدي غيّر العنوان لحمص' });
    expect(h.db.orderNote.create.mock.calls[0][0].data).toMatchObject({ orderId: ID, kind: 'customer', authorId: null, body: expect.stringContaining('بدي غيّر العنوان لحمص') });
    expect(h.db.orderActivity.create.mock.calls[0][0].data.action).toBe(LINK_ACTION.CHANGE);
    expect(h.db.customer.updateMany).toHaveBeenCalledTimes(1);
    // The audit keeps that he wrote one — not what (it may hold an address).
    expect(JSON.stringify(h.audit.mock.calls[0][0])).not.toContain('حمص');
    expect(h.db.order.updateMany.mock.calls[0][0].data.confirmationStatus).toBeUndefined();
  });

  it('IDEMPOTENT: a second «عدّل» after an answer writes nothing', async () => {
    h.db.order.findFirst.mockResolvedValue(row({ confirmLinkAnswer: 'CHANGE', confirmLinkAnsweredAt: NOW, confirmLinkNote: 'x' }));
    expect(await answerConfirmLink(TOKEN, { answer: 'CHANGE', note: 'y' }, NOW)).toMatchObject({ outcome: 'ALREADY' });
    expect(writes()).toEqual([]);
  });
});

describe('the token comes first', () => {
  it('NEGATIVE: a stranger\'s token reads no order and writes nothing', async () => {
    expect(await answerConfirmLink(`${ID}.zzz.${'0'.repeat(32)}`, { answer: 'CONFIRM' }, NOW)).toEqual({ ok: false, reason: 'BAD' });
    expect(await readConfirmLink('nonsense', NOW)).toEqual({ ok: false, reason: 'BAD' });
    expect(h.db.order.findFirst).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  it('an expired link writes nothing', async () => {
    const later = new Date(NOW.getTime() + 8 * 86_400_000);
    expect(await answerConfirmLink(TOKEN, { answer: 'NOT_MINE' }, later)).toEqual({ ok: false, reason: 'EXPIRED' });
    expect(writes()).toEqual([]);
  });
});

describe('the migration is additive', () => {
  it('adds four nullable columns and nothing else', () => {
    const sql = readFileSync(path.join(__dirname, '../../prisma/migrations/20261202140000_confirm_link/migration.sql'), 'utf8')
      .split('\n')
      .filter((l) => l.trim() && !l.trim().startsWith('--'));
    expect(sql).toHaveLength(4);
    for (const line of sql) expect(line).toMatch(/^ALTER TABLE "(orders|customers)" ADD COLUMN IF NOT EXISTS "[a-zA-Z_]+" (TEXT|TIMESTAMP\(3\));$/);
  });
});
