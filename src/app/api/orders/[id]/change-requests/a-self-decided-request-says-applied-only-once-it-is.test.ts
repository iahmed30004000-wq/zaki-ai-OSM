import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/types/auth';

/**
 * F-49 (A-019) — A REQUEST ITS RAISER MAY DECIDE IS NOT STORED «طُبِّق مباشرةً» BEFORE ANYTHING IS APPLIED.
 *
 * The raising door approves it on the spot (`readyToApply`) and the browser carries it out with a SECOND call. The note
 * said «طُبِّق مباشرةً — …» from the first call on, so when the second never came or was refused, the request said
 * «applied» on an order nobody changed (and «بانتظار التطبيق» showed «القرار: طُبِّق مباشرةً»). Now the first call stores
 * the same sentence said as WAITING, and the carry-out writes the sentence back (`a-carry-out-says-applied.test.ts`).
 * Status, decider and time are what they were. Harness of `the-holder-changes-her-own-order-until-it-enters-a-batch.test.ts`.
 */

const { db, requireContext, assertOrderAccess, createNotification, logAudit, offersNow } = vi.hoisted(() => ({
  // The visible offers of the product (7/12), as `visibleOffersFor` reads them. Empty = no offer for any count.
  offersNow: { current: [] as { productId: string; quantity: number; price: number; isDefault?: boolean }[] },
  db: {
    orderChangeRequest: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(async (..._a: unknown[]) => ({})) },
    shippingBatch: { findFirst: vi.fn() },
    order: { findFirst: vi.fn() },
    orderNote: { create: vi.fn() },
  },
  requireContext: vi.fn(),
  assertOrderAccess: vi.fn(),
  createNotification: vi.fn(async (..._a: unknown[]) => 1),
  logAudit: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/count-price-offers', () => ({ visibleOffersFor: async () => offersNow.current }));
vi.mock('@/lib/auth', () => ({ requireAuth: vi.fn() }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/rbac', () => ({
  assertOrderAccess: (...a: unknown[]) => assertOrderAccess(...a),
  assertOrderReadable: vi.fn(),
}));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock('@/lib/notification', () => ({ createNotification: (...a: unknown[]) => createNotification(...a) }));
vi.mock('@/lib/notify', () => ({ afterResponse: (fn: () => Promise<void>) => void fn() }));

import { attachGrants } from '@/lib/authorization';
import { computeEffectiveGrants } from '@/lib/permissions-core';
import { EDIT_WINDOW_NOTE_AR, EDIT_WINDOW_OWNER_NOTE_AR } from '@/lib/edit-confirmed-window';
import { appliedNoteOf, awaitingNote } from '@/lib/self-decided-note';
import { POST } from './route';

const LIVE_AGENT = [
  'ai.assist', 'ai.use', 'confirmation.issues', 'confirmation.issues_correct', 'confirmation.pull', 'confirmation.raise_issue',
  'confirmation.reassign', 'confirmation.supervise', 'confirmation.winback', 'confirmation.work', 'customers.view_basic', 'insights.view',
  'orders.change_price', 'orders.claim', 'orders.confirm', 'orders.contact_log', 'orders.edit', 'orders.note', 'orders.rating_link',
  'orders.release', 'orders.request_change', 'orders.view',
];
const WITH_KEY = [...LIVE_AGENT, 'orders.edit_confirmed'];
const NO_PRICE = WITH_KEY.filter((k) => k !== 'orders.change_price');
const SUPERVISOR = ['orders.view', 'orders.request_change', 'control.change_requests', 'control.change_requests_view', 'orders.change_price'];
const WAREHOUSE_HAND = ['orders.view', 'orders.request_change', 'ops.decide_changes', 'ops.ship', 'orders.change_price'];

async function person(id: string, role: string, keys: string[]): Promise<SessionUser> {
  const base = { id, email: `${id}@x`, name: id, role, roleId: `r-${id}`, status: 'ACTIVE', companyId: 'c1' } as unknown as SessionUser;
  const grants = await computeEffectiveGrants(base as never, {
    roleRows: async () => keys.map((k) => ({ permission: k, scope: 'ALL_COMPANY', scopeIds: null })),
    overrideRows: async () => [],
  });
  return attachGrants(base, grants);
}

const COUNTRY = { workHoursStart: '09:00', workHoursEnd: '17:00', weekendDays: [5], timezone: 'Asia/Amman', minorUnit: 3 };

/** A confirmed order Salma holds, in no batch, nothing printed, nothing shipped. */
const confirmed = (over: Record<string, unknown> = {}) => ({
  id: 'o1', companyId: 'c1', storeId: 's1', orderNumber: 'SY-5', confirmationStatus: 'CONFIRMED',
  shippingStatus: 'NOT_READY', shippedAt: null, labelPrintedAt: null, claimedById: 'salma', shippingBatchId: null,
  ...over,
});

const EDIT = { intent: 'EDIT', reason: 'الزبون غيّر العنوان بالتلفون', changes: { customerAddress: { to: 'شارع جديد' } } };
// 6/12: a changed count carries no old price — the new count comes with its typed, checked price (1 → 5 at 50)
const EDIT_MONEY = { intent: 'EDIT', reason: 'الزبون زاد الكمية بالتلفون', priceChecked: true, changes: { quantity: { to: 5 }, sellingPrice: { to: 50 } } };
const POSTPONE = { intent: 'POSTPONE', reason: 'الزبون مسافر', postponeUntil: new Date(Date.now() + 5 * 86_400_000).toISOString() };
const CANCEL = { intent: 'CANCEL', reason: 'الزبون تراجع بالاتصال', cancelReason: 'CUSTOMER_CHANGED_MIND' };

const OLD_NOTE = 'طُبِّق مباشرةً — رافعُه يملك البتَّ فيه، والطرد لم يُسلَّم لشركة الشحن بعد.';

async function raise(user: SessionUser, order: Record<string, unknown>, body: Record<string, unknown>, batch: Record<string, unknown> | null = null) {
  requireContext.mockResolvedValue({ user, companyId: 'c1', storeId: 's1', country: COUNTRY });
  assertOrderAccess.mockResolvedValue({ allowed: true, order });
  db.shippingBatch.findFirst.mockResolvedValue(batch);
  const res = await POST(
    new Request('http://localhost/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: 'o1' }) }
  );
  // The notification is sent after the response: let it run before looking.
  await new Promise((r) => setTimeout(r, 0));
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

const decided = () => (db.orderChangeRequest.update.mock.calls[0] as unknown as [{ where: { id: string }; data: Record<string, unknown> }] | undefined)?.[0];

beforeEach(() => {
  vi.clearAllMocks();
  offersNow.current = [];
  db.orderChangeRequest.findFirst.mockResolvedValue(null);
  db.orderChangeRequest.create.mockImplementation(async ({ data }: any) => ({ id: 'cr1', ...data }));
  db.order.findFirst.mockResolvedValue({ quantity: 1, productId: 'p1', sellingPrice: 10, discountAmount: 0, customerNotes: null, regionId: null, deliveryAddress: null, customer: {} });
  db.shippingBatch.findFirst.mockResolvedValue(null);
});

const sentences = [
  ['the holder’s own window', EDIT_WINDOW_NOTE_AR],
  ['the owner’s window', EDIT_WINDOW_OWNER_NOTE_AR],
  ['a raiser who may decide', OLD_NOTE],
] as const;

describe('the raising door, for a request its raiser decides on the spot', () => {
  it.each([
    ['the holder (her window)', 'salma', 'CONFIRMATION_AGENT', WITH_KEY, EDIT_WINDOW_NOTE_AR],
    ['a supervisor (the old sentence)', 'sup', 'CUSTOM', SUPERVISOR, OLD_NOTE],
  ])('%s: APPROVED with her name and time, and the note says it WAITS — never «طُبِّق» before the carry-out', async (_n, id, role, keys, sentence) => {
    const who = await person(id, role, keys);
    const res = await raise(who, confirmed({ claimedById: id === 'salma' ? 'salma' : null }), CANCEL);

    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.readyToApply).toBe(true);
    const note = String(decided()!.data.decisionNote);
    expect(decided()!.data).toMatchObject({ status: 'APPROVED', decidedById: id });
    expect(note.startsWith('طُبِّق'), 'the request says it was applied before anything was').toBe(false);
    expect(note).toContain('ينتظر التطبيق');
    // …and it is the same sentence, which the carry-out turns back into exactly what was always stored.
    expect(appliedNoteOf(note)).toBe(sentence);
  });
});

describe('the waiting sentence and the applied one', () => {
  it.each(sentences)('%s: there and back is the same sentence', (_n, sentence) => {
    expect(awaitingNote(sentence)).not.toBe(sentence);
    expect(appliedNoteOf(awaitingNote(sentence))).toBe(sentence);
  });

  it('a note that is not a waiting one is never rewritten', () => {
    for (const note of [null, undefined, '', 'طُبِّق مباشرةً', 'وافق المشرف بعد الاتصال', OLD_NOTE]) expect(appliedNoteOf(note)).toBeNull();
  });
});
