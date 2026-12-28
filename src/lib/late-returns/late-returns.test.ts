import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «المرتجعات المتأخرة عند شركة الشحن» (board task 2) — the job's step and the send, against a fake database, a fake courier and a
 * fake WhatsApp. The board's list, one by one: OFF asks and sends nothing; a trial shows and sends nothing; each courier code
 * goes to its own list and only «still with us» reaches the sheet; a courier that does not answer gets nothing sent and is asked
 * again later the same day; the same day twice, or a restart in the middle of the send, is one message a person; the bell after
 * N sheets; one courier ON beside another OFF; and no order, stock or money is written.
 */

const h = vi.hoisted(() => {
  const doc: Record<string, unknown> = {};
  const DAY = 86_400_000;
  return {
    DAY,
    doc,
    waiting: [] as Array<Record<string, unknown>>,
    outForDelivery: [] as Array<Record<string, unknown>>,
    lines: [] as Array<Record<string, unknown>>,
    answers: {} as Record<string, string>,
    asked: [] as string[][],
    askedCouriers: [] as string[],
    send: vi.fn(),
    notify: vi.fn(),
    audit: vi.fn(),
    writes: vi.fn(),
  };
});

vi.mock('../db', () => {
  const db = {
    company: {
      findUnique: async () => ({ settings: JSON.stringify(h.doc) }),
      findMany: async () => [{ id: 'c1', settings: JSON.stringify(h.doc) }],
    },
    order: {
      findMany: async (q: { where: { shippingStatus?: unknown } }) => (q.where.shippingStatus === 'OUT_FOR_DELIVERY' ? h.outForDelivery : h.waiting),
      count: async () => 2,
      update: h.writes,
      updateMany: h.writes,
    },
    orderActivity: { findMany: async () => h.lines, create: h.writes },
    deliveryProvider: {
      findFirst: async (q: { where: { id: string } }) => ({ id: q.where.id, name: q.where.id === 'p-on' ? 'شركة أ' : 'شركة ب', code: 'X', adapterCode: 'LOGESTECHS', apiEnabled: true }),
    },
    store: { findFirst: async () => ({ id: 's1', country: { timezone: 'Asia/Damascus' } }) },
    stockMovement: { create: h.writes },
  };
  return { db, default: db };
});
vi.mock('../company-settings', () => ({
  updateCompanySettings: async (_c: string, key: string, change: (cur: unknown) => unknown) => {
    h.doc[key] = change(h.doc[key]);
    return h.doc[key];
  },
}));
vi.mock('../couriers', () => ({
  adapterFor: (courier: { id: string }) => ({
    automated: true,
    fetchEvents: async (barcodes: string[]) => {
      h.asked.push(barcodes);
      h.askedCouriers.push(courier.id);
      return barcodes.map((b) => ({ trackingNumber: b, rawStatus: h.answers[b] ?? 'ERROR', occurredAt: new Date(), status: null, ...(h.answers[b] ? {} : { errorClass: 'UNREACHABLE' }) }));
    },
  }),
}));
vi.mock('../whatsapp/send', () => ({ sendFileToContact: (...a: unknown[]) => h.send(...a) }));
vi.mock('../notification', () => ({ createNotification: (...a: unknown[]) => h.notify(...a) }));
vi.mock('../audit', () => ({ logAudit: (...a: unknown[]) => h.audit(...a) }));

import { stepOne, type Ctx } from './run';
import { DEFAULT_RULE, forgetLateReturnsRules, parseRule, phoneProblem, type LateReturnsRule } from './config';
import { lateReturnsJob } from '../jobs/definitions/late-returns';
import { olderThanWhereOn, daysWaitedOf } from '../age-piles';
import { sheetRows, SHEET_HEADER } from './sheet';

// 12:00 in Damascus (UTC+3): past the default hour (11).
const NOW = new Date('2026-12-28T09:00:00.000Z');
const ago = (days: number) => new Date(NOW.getTime() - days * h.DAY);

const ON: LateReturnsRule = parseRule({
  ...DEFAULT_RULE,
  mode: 'ON',
  templateName: 'late_sheet',
  recipients: [
    { name: 'هيثم', phone: '962790000001' },
    { name: 'سامر', phone: '971500000002' },
  ],
});

const ctx = (rule: LateReturnsRule = ON, now: Date = NOW): Ctx => ({
  companyId: 'c1',
  key: 'p-on:s1',
  storeId: 's1',
  rule,
  courier: { id: 'p-on', name: 'شركة أ', code: 'X', adapterCode: 'LOGESTECHS', apiEnabled: true },
  timezone: 'Asia/Damascus',
  now,
});

const order = (n: number, days: number) => ({
  id: `o${n}`,
  orderNumber: `SY-${n}`,
  trackingNumber: `B${n}`,
  returnedAt: ago(days),
  failedAt: null,
  deliveredAt: null,
  updatedAt: ago(days),
});

const state = () => (h.doc.lateReturnsState as { states: Record<string, any> } | undefined)?.states['p-on:s1'];

beforeEach(() => {
  for (const k of Object.keys(h.doc)) delete h.doc[k];
  h.waiting = [order(1, 12), order(2, 11), order(3, 15), order(4, 10), order(5, 20)];
  h.outForDelivery = [];
  h.lines = [];
  h.answers = {
    B1: 'RETURNED_BY_RECIPIENT',
    B2: 'DELIVERED_TO_SENDER',
    B3: 'DELIVERED_TO_RECIPIENT',
    B4: 'CANCELLED',
    // B5: no answer about this one parcel
  };
  h.asked.length = 0;
  h.askedCouriers.length = 0;
  h.send.mockReset();
  h.send.mockImplementation(async (_c: string, r: { phone: string }) => ({ ok: true, wamid: `w-${r.phone}`, kind: 'TEMPLATE', mediaId: 'm1', messageId: 'x' }));
  h.notify.mockReset().mockResolvedValue(undefined);
  h.audit.mockReset().mockResolvedValue(undefined);
  h.writes.mockReset();
  forgetLateReturnsRules();
});

describe('OFF is today', () => {
  it('asks the courier nothing and sends nothing', async () => {
    expect(await stepOne(ctx({ ...ON, mode: 'OFF' }))).toBe('OFF');
    expect(h.asked).toEqual([]);
    expect(h.send).not.toHaveBeenCalled();
    expect(h.doc).toEqual({});
  });

  it('ON with nobody to send to, or no template, is incomplete — and incomplete is OFF', async () => {
    expect(await stepOne(ctx({ ...ON, recipients: [] }))).toBe('OFF');
    expect(await stepOne(ctx({ ...ON, templateName: null }))).toBe('OFF');
    expect(h.asked).toEqual([]);
  });
});

describe('a trial prepares and shows, and sends nothing', () => {
  it('asks the courier, keeps the answers, and stops at «shown»', async () => {
    const trial = { ...ON, mode: 'TRIAL' as const };
    expect(await stepOne(ctx(trial))).toBe('ASKED');
    expect(await stepOne(ctx(trial))).toBe('SHOWN');
    expect(h.send).not.toHaveBeenCalled();
    expect(state().scan.answers.AT_COURIER).toEqual(['o1']);
    expect(state().lastRunDay).toBe('2026-12-28');
  });
});

describe('each code to its own list — and only «still with them» on the sheet', () => {
  it('RETURNED_BY_RECIPIENT → the sheet; TO_SENDER → the warehouse; TO_RECIPIENT → a person; another → review; none → counted', async () => {
    expect(await stepOne(ctx())).toBe('ASKED');
    const a = state().scan.answers;
    expect(a.AT_COURIER).toEqual(['o1']);
    expect(a.WAREHOUSE_CHECK).toEqual(['o2']);
    expect(a.NEEDS_PERSON).toEqual(['o3']);
    expect(a.REVIEW).toEqual(['o4']);
    expect(a.NO_ANSWER).toEqual(['o5']);
    expect(state().scan.noBarcode).toBe(2);

    expect(await stepOne(ctx())).toBe('SENT');
    // The sheet holds the one parcel still with them: never the one they say they handed back, nor the one the customer took.
    for (const call of h.send.mock.calls) {
      const opts = call[3] as { template: { bodyValues: string[] } };
      expect(opts.template.bodyValues[1]).toBe('1');
    }
  });

  it('a parcel «خرج للتوصيل» the courier called «راجع» 10 days ago enters the check; one said 9 days ago does not', async () => {
    h.waiting = [];
    h.outForDelivery = [
      { id: 'o7', orderNumber: 'SY-7', trackingNumber: 'B7' },
      { id: 'o8', orderNumber: 'SY-8', trackingNumber: 'B8' },
    ];
    h.lines = [
      { orderId: 'o7', newStatus: 'RETURNED', createdAt: ago(10) },
      { orderId: 'o8', newStatus: 'RETURNED', createdAt: ago(9) },
    ];
    h.answers = { B7: 'RETURNED_BY_RECIPIENT', B8: 'RETURNED_BY_RECIPIENT' };
    await stepOne(ctx());
    expect(h.asked.flat()).toEqual(['B7']);
  });
});

describe('nine days is out, ten is in', () => {
  it('draws the line where the «المدّة» column does', () => {
    const where = olderThanWhereOn(['returnedAt'], 10, NOW) as { OR: Array<{ AND: Array<{ returnedAt: { lte: Date } }> }> };
    const cutoff = where.OR[0].AND[0].returnedAt.lte;
    expect(ago(10) <= cutoff).toBe(true);
    expect(ago(9) <= cutoff).toBe(false);
    expect(daysWaitedOf(ago(10), NOW)).toBe(10);
    expect(daysWaitedOf(ago(9), NOW)).toBe(9);
  });
});

describe('the courier does not answer at all', () => {
  it('sends nothing, waits, and asks again later the same day', async () => {
    h.answers = {};
    expect(await stepOne(ctx())).toBe('OUTAGE');
    expect(state().scan.outage).toBeTruthy();
    expect(await stepOne(ctx(ON, new Date(NOW.getTime() + 10 * 60_000)))).toBe('WAITING');
    expect(h.asked).toHaveLength(1);
    h.answers = { B1: 'RETURNED_BY_RECIPIENT' };
    expect(await stepOne(ctx(ON, new Date(NOW.getTime() + 31 * 60_000)))).toBe('ASKED');
    expect(h.asked.length).toBeGreaterThan(1);
    expect(h.send).not.toHaveBeenCalled();
  });
});

describe('the two-minute sweep is not held up', () => {
  it('a wake asks no more than its allowance; the rest wait for the next wake, and the check finishes then', async () => {
    const budget = { calls: 2, until: Number.POSITIVE_INFINITY };
    expect(await stepOne({ ...ctx(), budget })).toBe('ASKED');
    // The oldest first: 20 days, then 15.
    expect(h.asked.flat()).toEqual(['B5', 'B3']);
    expect(state().scan.doneAt).toBeNull();
    expect(await stepOne({ ...ctx(), budget })).toBe('WAITING');
    expect(h.asked).toHaveLength(1);
    expect(await stepOne({ ...ctx(), budget: { calls: 20, until: Number.POSITIVE_INFINITY } })).toBe('ASKED');
    expect(state().scan.doneAt).not.toBeNull();
    expect(state().scan.answers.AT_COURIER).toEqual(['o1']);
  });

  it('past the wake’s time no new chunk is asked; what was answered is kept', async () => {
    h.waiting = Array.from({ length: 25 }, (_, i) => order(100 + i, 12));
    h.answers = Object.fromEntries(h.waiting.map((o) => [o.trackingNumber as string, 'CANCELLED']));
    expect(await stepOne({ ...ctx(), budget: { calls: 40, until: 100, clock: () => 200 } })).toBe('ASKED');
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]).toHaveLength(10);
    expect(state().scan.answers.REVIEW).toHaveLength(10);
    expect(state().scan.doneAt).toBeNull();
  });
});

describe('one message a person a day', () => {
  it('the same day twice sends once', async () => {
    await stepOne(ctx());
    expect(await stepOne(ctx())).toBe('SENT');
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(await stepOne(ctx(ON, new Date(NOW.getTime() + 20 * 60_000)))).toBe('NOT_DUE');
    expect(h.send).toHaveBeenCalledTimes(2);
  });

  it('a restart in the middle of the send: the person claimed before it is not sent to again', async () => {
    await stepOne(ctx());
    // The run that died had claimed هيثم and called Meta, and never marked it.
    h.doc.lateReturnsState = {
      v: 1,
      states: { 'p-on:s1': { ...state(), send: { day: '2026-12-28', at: NOW.toISOString(), byUserId: null, count: 1, recipients: [{ name: 'هيثم', phone: '962790000001', status: 'PENDING' }] } } },
    };
    expect(await stepOne(ctx())).toBe('SENT');
    expect(h.send).toHaveBeenCalledTimes(1);
    expect((h.send.mock.calls[0][1] as { phone: string }).phone).toBe('971500000002');
  });

  it('an empty sheet sends nothing, and the turn is done', async () => {
    h.answers = { B1: 'DELIVERED_TO_SENDER', B2: 'DELIVERED_TO_SENDER', B3: 'CANCELLED', B4: 'CANCELLED', B5: 'CANCELLED' };
    await stepOne(ctx());
    expect(await stepOne(ctx())).toBe('EMPTY');
    expect(h.send).not.toHaveBeenCalled();
    expect(state().lastRunDay).toBe('2026-12-28');
  });
});

describe('the bell after N sheets', () => {
  it('rings once, to the returns desk, with the order number', async () => {
    await stepOne(ctx({ ...ON, alertAfter: 2 }));
    h.doc.lateReturnsState = { v: 1, states: { 'p-on:s1': { ...state(), counts: { o1: 1 } } } };
    await stepOne(ctx({ ...ON, alertAfter: 2 }));
    expect(h.notify).toHaveBeenCalledTimes(1);
    const n = h.notify.mock.calls[0][0] as { audience: unknown; message: string };
    expect(n.audience).toEqual({ permission: 'ops.returns' });
    expect(n.message).toContain('SY-1');
    expect(state().counts).toEqual({ o1: 2 });
    expect(state().alerted).toEqual(['o1']);
  });

  it('a parcel the courier did not answer about this time keeps its count; one that left the check is forgotten', async () => {
    await stepOne(ctx());
    const answered = state().scan.answers as Record<string, string[]>;
    const notOnSheet = Object.entries(answered).find(([b, ids]) => b !== 'AT_COURIER' && ids.length > 0)![1][0];
    h.doc.lateReturnsState = { v: 1, states: { 'p-on:s1': { ...state(), counts: { [notOnSheet]: 2, gone: 2 } } } };
    await stepOne(ctx());
    expect(state().counts).toEqual({ o1: 1, [notOnSheet]: 2 });
  });

  it('a second send the same day (a press after the job) counts nothing again', async () => {
    await stepOne(ctx({ ...ON, alertAfter: 2 }));
    h.doc.lateReturnsState = { v: 1, states: { 'p-on:s1': { ...state(), counts: { o1: 1 }, countedDay: '2026-12-28' } } };
    await stepOne(ctx({ ...ON, alertAfter: 2 }));
    expect(state().counts).toEqual({ o1: 1 });
    expect(h.notify).not.toHaveBeenCalled();
  });
});

describe('a send that reached nobody', () => {
  it('is not the turn: tried again after half an hour, the same day', async () => {
    h.send.mockResolvedValue({ ok: false, code: 'NOT_CONNECTED', error: 'x' });
    await stepOne(ctx());
    expect(await stepOne(ctx())).toBe('NOT_SENT');
    expect(state().lastRunDay).toBeNull();
    expect(await stepOne(ctx(ON, new Date(NOW.getTime() + 10 * 60_000)))).toBe('WAITING');
    h.send.mockImplementation(async (_c: string, r: { phone: string }) => ({ ok: true, wamid: `w-${r.phone}`, kind: 'TEMPLATE', mediaId: 'm1', messageId: 'x' }));
    expect(await stepOne(ctx(ON, new Date(NOW.getTime() + 31 * 60_000)))).toBe('SENT');
    expect(state().lastRunDay).toBe('2026-12-28');
  });
});

describe('what the courier receives, and what is written', () => {
  it('four columns: barcode, order number, our date, days — no name, phone, address or price', () => {
    expect([...SHEET_HEADER]).toEqual(['رقم الطرد', 'رقم الطلب', 'تاريخ الرجوع', 'كم يوم']);
    const rows = sheetRows(
      [
        { id: 'b', orderNumber: 'SY-2', trackingNumber: 'B2', since: ago(11), kind: 'PENDING' },
        { id: 'a', orderNumber: 'SY-1', trackingNumber: 'B1', since: ago(12), kind: 'PENDING' },
      ],
      NOW,
      'Asia/Damascus'
    );
    expect(rows).toEqual([
      ['B1', 'SY-1', '2026-12-16', 12],
      ['B2', 'SY-2', '2026-12-17', 11],
    ]);
  });

  it('no order status, stock or money is written by a whole turn', async () => {
    await stepOne(ctx());
    await stepOne(ctx());
    expect(h.send).toHaveBeenCalled();
    expect(h.writes).not.toHaveBeenCalled();
    // The audit line names the people, never their numbers.
    expect(JSON.stringify(h.audit.mock.calls)).not.toContain('962790000001');
  });
});

describe('a Syrian number is refused', () => {
  it('with its reason; a Jordanian one passes', () => {
    expect(phoneProblem('+963 944 000 000')).toMatch(/سوري/);
    expect(phoneProblem('00963944000000')).toMatch(/سوري/);
    expect(phoneProblem('962790000001')).toBeNull();
    expect(phoneProblem('0790000001')).toBeTruthy();
    // A Syrian number stored by hand is dropped at the read: it never gets a message.
    expect(parseRule({ recipients: [{ name: 'x', phone: '963944000000' }] }).recipients).toEqual([]);
  });
});

describe('the job: one courier ON beside another OFF', () => {
  it('asks only the courier that is ON', async () => {
    h.doc.lateReturns = { v: 1, rules: { 'p-on:s1': ON, 'p-off:s1': { ...ON, mode: 'OFF' } } };
    const r = await lateReturnsJob.run({ now: NOW } as never);
    expect(h.askedCouriers.length).toBeGreaterThan(0);
    expect(new Set(h.askedCouriers)).toEqual(new Set(['p-on']));
    expect(r.detail).toMatch(/انسألت/);
  });
});
