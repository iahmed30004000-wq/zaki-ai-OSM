import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * AU-F05-2 (c3) — A DECISION LINE THE DOOR NEVER SAVED SAYS SO ON THE ORDER'S TIMELINE.
 *
 * The order window writes her call line (`PHONE · CONFIRMED` / `PHONE · REJECTED`) BEFORE the confirmation door answers. When the door
 * refuses, the line stays and read «وافق على الطلب» for a yes that never happened. Nothing written changes (the owner's safest option):
 * the timeline reads the line next to the status log — a window decision line with no CONFIRMATION log of the same value, by the same
 * person, at or after it and before her next decision line, keeps its title and adds « — لم يُحفظ القرار». The bots' lines (`OTHER`,
 * written in one transaction with their log) are never marked.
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
  },
}));
vi.mock('./db', () => ({ db }));

import { orderTimeline } from './order-timeline';

const at = (iso: string) => new Date(iso);
const SUFFIX = ' — لم يُحفظ القرار';

const line = (id: string, iso: string, result: string, over: Record<string, unknown> = {}) => ({
  id, createdAt: at(iso), attemptNumber: 1, contactMethod: 'PHONE', result, employeeId: 'u1', note: null, ...over,
});
const log = (id: string, iso: string, newValue: string, over: Record<string, unknown> = {}) => ({
  id, createdAt: at(iso), statusType: 'CONFIRMATION', previousValue: 'IN_PROGRESS', newValue, changedById: 'u1', note: null, ...over,
});

const contactTitles = async () =>
  (await orderTimeline(db as never, 'o1')).filter((e) => e.kind === 'CONTACT').map((e) => e.title);

beforeEach(() => {
  vi.clearAllMocks();
  for (const table of [
    db.orderStatusLog, db.orderClaimHistory, db.orderContactAttempt, db.deliveryAttempt,
    db.orderNote, db.orderActivity, db.orderChangeRequest, db.orderIssue, db.callLog, db.callHelperReading,
  ]) {
    table.findMany.mockResolvedValue([]);
  }
  db.user.findMany.mockResolvedValue([{ id: 'u1', name: 'سارة' }, { id: 'u2', name: 'منى' }]);
});

describe('a decision line the door never saved says so', () => {
  it('a CONFIRMED line with no status log after it is marked', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    expect(await contactTitles()).toEqual([`محاولة اتصال 1 عبر هاتف — وافق على الطلب${SUFFIX}`]);
  });

  it('the same line followed by her CONFIRMED log reads exactly as today', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:00:01Z', 'CONFIRMED')]);
    expect(await contactTitles()).toEqual(['محاولة اتصال 1 عبر هاتف — وافق على الطلب']);
  });

  it('a log written in the same instant as the line counts (at or after)', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    expect(await contactTitles()).toEqual(['محاولة اتصال 1 عبر هاتف — وافق على الطلب']);
  });

  it('a refused press then a successful retry from the same dialog (one line, a later log) is not marked', async () => {
    // The retry from the open dialog does not write the line again (`lineWritten`); the door's yes comes minutes later.
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:04:00Z', 'CONFIRMED')]);
    expect(await contactTitles()).toEqual(['محاولة اتصال 1 عبر هاتف — وافق على الطلب']);
  });

  it('a refused press, the dialog closed, then a new press that was saved: only the first line is marked', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([
      line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED'),
      line('t2', '2026-12-01T10:05:00Z', 'CONFIRMED', { attemptNumber: 2 }),
    ]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:05:01Z', 'CONFIRMED')]);
    expect(await contactTitles()).toEqual([
      `محاولة اتصال 1 عبر هاتف — وافق على الطلب${SUFFIX}`,
      'محاولة اتصال 2 عبر هاتف — وافق على الطلب',
    ]);
  });

  it('a REJECTED line with no log is marked, and one with her REJECTED log is not', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'REJECTED')]);
    expect(await contactTitles()).toEqual([`محاولة اتصال 1 عبر هاتف — رفض الطلب${SUFFIX}`]);

    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:00:02Z', 'REJECTED')]);
    expect(await contactTitles()).toEqual(['محاولة اتصال 1 عبر هاتف — رفض الطلب']);
  });

  it('a log of the other decision does not save this one', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'REJECTED')]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:00:02Z', 'CONFIRMED')]);
    expect(await contactTitles()).toEqual([`محاولة اتصال 1 عبر هاتف — رفض الطلب${SUFFIX}`]);
  });

  it('the twin «reject as duplicate»: her CONFIRMED line followed by a REJECTED log is marked (the yes was never saved)', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:01:00Z', 'REJECTED')]);
    expect(await contactTitles()).toEqual([`محاولة اتصال 1 عبر هاتف — وافق على الطلب${SUFFIX}`]);
  });

  it('a bot line (OTHER) is never marked — with its log, and without one', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED', { contactMethod: 'OTHER' })]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    expect(await contactTitles()).toEqual(['محاولة اتصال 1 عبر أخرى — وافق على الطلب']);

    db.orderStatusLog.findMany.mockResolvedValue([]);
    db.orderContactAttempt.findMany.mockResolvedValue([line('t2', '2026-12-01T10:00:00Z', 'REJECTED', { contactMethod: 'OTHER' })]);
    expect(await contactTitles()).toEqual(['محاولة اتصال 1 عبر أخرى — رفض الطلب']);
  });

  it('a log by a DIFFERENT person does not count', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:00:05Z', 'CONFIRMED', { changedById: 'u2' })]);
    expect(await contactTitles()).toEqual([`محاولة اتصال 1 عبر هاتف — وافق على الطلب${SUFFIX}`]);
  });

  it('a log of another status type does not count', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:00:05Z', 'CONFIRMED', { statusType: 'SHIPPING' })]);
    expect(await contactTitles()).toEqual([`محاولة اتصال 1 عبر هاتف — وافق على الطلب${SUFFIX}`]);
  });

  it('a log a little BEFORE the line counts (older code asked the door first, then wrote the line)', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s0', '2026-12-01T09:59:59Z', 'CONFIRMED')]);
    expect(await contactTitles()).toEqual(['محاولة اتصال 1 عبر هاتف — وافق على الطلب']);
  });

  it('a log before her PREVIOUS decision line counts for that line, never for the later one', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([
      line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED'),
      line('t2', '2026-12-01T10:05:00Z', 'CONFIRMED', { attemptNumber: 2 }),
    ]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s0', '2026-12-01T09:59:59Z', 'CONFIRMED')]);
    expect(await contactTitles()).toEqual([
      'محاولة اتصال 1 عبر هاتف — وافق على الطلب',
      `محاولة اتصال 2 عبر هاتف — وافق على الطلب${SUFFIX}`,
    ]);
  });

  it("a colleague's decision line between her line and her log does not end her window", async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([
      line('t1', '2026-12-01T10:00:00Z', 'CONFIRMED'),
      line('t2', '2026-12-01T10:01:00Z', 'CONFIRMED', { attemptNumber: 2, employeeId: 'u2' }),
    ]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:02:00Z', 'CONFIRMED')]);
    expect(await contactTitles()).toEqual([
      'محاولة اتصال 1 عبر هاتف — وافق على الطلب',
      // The colleague's own line has no log of hers: it is the one marked.
      `محاولة اتصال 2 عبر هاتف — وافق على الطلب${SUFFIX}`,
    ]);
  });

  it('two of her lines in the same millisecond: ordered by createdAt then id, a log at that instant saves the LAST of them only', async () => {
    // Given in reverse id order on purpose: the answer does not depend on how the rows arrive.
    db.orderContactAttempt.findMany.mockResolvedValue([
      line('t-b', '2026-12-01T10:00:00Z', 'CONFIRMED', { attemptNumber: 2 }),
      line('t-a', '2026-12-01T10:00:00Z', 'CONFIRMED', { attemptNumber: 1 }),
    ]);
    db.orderStatusLog.findMany.mockResolvedValue([log('s1', '2026-12-01T10:00:00Z', 'CONFIRMED')]);
    const byId = new Map((await orderTimeline(db as never, 'o1')).filter((e) => e.kind === 'CONTACT').map((e) => [e.id, e.title]));
    expect(byId.get('ct_t-a')).toBe(`محاولة اتصال 1 عبر هاتف — وافق على الطلب${SUFFIX}`);
    expect(byId.get('ct_t-b')).toBe('محاولة اتصال 2 عبر هاتف — وافق على الطلب');
  });

  it('a line that is not a decision is never marked', async () => {
    db.orderContactAttempt.findMany.mockResolvedValue([
      line('t1', '2026-12-01T10:00:00Z', 'NO_ANSWER'),
      line('t2', '2026-12-01T10:05:00Z', 'CALLBACK_REQUESTED', { attemptNumber: 2 }),
    ]);
    expect(await contactTitles()).toEqual([
      'محاولة اتصال 1 عبر هاتف — لم يرد',
      'محاولة اتصال 2 عبر هاتف — طلب معاودة الاتصال',
    ]);
  });
});
