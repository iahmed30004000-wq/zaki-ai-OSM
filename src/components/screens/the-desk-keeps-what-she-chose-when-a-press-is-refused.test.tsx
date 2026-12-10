// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * F-13 — beside the audit's proof (kept as it came): the rejection twin of case 4, the typing sent when the card goes away, and a refusal that is said and re-reads the desk.
 * (Harness: the proof's.)
 *
 * AUDIT PROOF (area: confirmation) — the reference hole on «شغلي».
 *
 * Every test here states the CORRECT behaviour, so it FAILS on today's code:
 *
 *   1. an outcome press does not leave while HER OWN save of the same order is still in flight (both carry the same `expectedVersion`,
 *      so one of the two is refused by the version check: either the outcome is refused blaming «شخص آخر», or the typed field is lost);
 *   2. the «تعديل الطلب» panel she opened on one order is not open on the NEXT order (an order with no logged call, whose edit the door refuses);
 *   3. a postponement to TODAY is never sent as a moment that already passed (the date field allows today; the desk sends 10:00);
 *   4. a postponement the server refuses keeps what she chose (the panel is closed before the answer today).
 *
 * The mocks are copied from `src/components/screens/shughli-the-agents-screen.test.tsx`; only `apiFetch` (the PATCH of the inline
 * editor) is made controllable. Fake data only.
 */

const { apiJson, apiFetch, phone, clock, permissions, address } = vi.hoisted(() => ({
  apiJson: vi.fn(),
  apiFetch: vi.fn(),
  phone: { value: true },
  clock: { now: 1_800_000_000_000 },
  permissions: { value: [] as string[] },
  address: { value: '' },
}));

const AGENT_KEYS = ['confirmation.work', 'confirmation.pull', 'orders.view', 'orders.contact_log', 'orders.note', 'orders.create', 'confirmation.raise_issue', 'ai.assist'];

vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a), apiFetch: (...a: unknown[]) => apiFetch(...a) }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(address.value),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/confirmation/mine',
}));
vi.mock('@/context/AppContext', () => ({
  useApp: () => ({ locale: 'ar', t: {}, currentUser: { id: 'u1', name: 'ألف', role: 'CONFIRMATION_AGENT', permissions: permissions.value, status: 'ACTIVE' } }),
}));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => phone.value }));
vi.mock('@/hooks/useLiveRefresh', () => ({
  useLiveRefresh: (load: () => Promise<unknown>) => {
    const latest = React.useRef(load);
    latest.current = load;
    React.useEffect(() => {
      void latest.current();
    }, []);
  },
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn(), warn: vi.fn() }) }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => async () => true, useAsk: () => async () => null }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/hooks/useRegions', () => ({ useRegions: () => ({ regions: [{ id: 'r1', name: 'المحافظة الأولى' }], countryName: '', currency: null, loading: false }) }));
vi.mock('@/hooks/useProducts', () => ({ useProducts: () => ({ products: [], loading: false }) }));
vi.mock('@/components/orders/OrderDetailModal', () => ({ OrderDetailModal: () => <div role="dialog" aria-label="نافذة الطلب" /> }));
vi.mock('@/components/orders/CreateOrderModal', () => ({ CreateOrderModal: () => null }));
vi.mock('@/components/orders/OrderNotes', () => ({ OrderNotes: ({ canWrite }: { canWrite: boolean }) => <div data-notes={String(canWrite)} /> }));
vi.mock('@/components/screens/confirmation/AssistantDialog', () => ({ AssistantDialog: () => <div role="dialog" aria-label="المساعد" /> }));
vi.mock('@/components/screens/ConfirmationPostponedScreen', () => ({ ConfirmationPostponedScreen: () => <div data-testid="postponed" /> }));

import { ConfirmationMineScreen } from '@/components/screens/ConfirmationMineScreen';

type Row = Record<string, unknown> & { id: string; orderNumber: string };

const row = (id: string, over: Record<string, unknown> = {}): Row => ({
  id,
  orderNumber: `ORD-${id}`,
  merchantRef: null,
  confirmationStatus: 'NEW',
  state: 'PENDING_CONFIRMATION',
  previousOrders: 0,
  version: 4,
  totalAmount: 25,
  currency: 'JOD',
  claimedAt: '2027-01-15T07:00:00.000Z',
  firstActionAt: null,
  postponedUntil: null,
  postponePreferredTime: null,
  postponeCount: 0,
  noAnswerCount: 0,
  source: 'LANDING_PAGE',
  regionId: 'r1',
  region: { name: 'المحافظة الأولى' },
  moderatorId: null,
  moderator: null,
  createdBy: null,
  channel: null,
  customer: { id: `c-${id}`, fullName: `زبون تجريبي ${id}`, phone: '0790000001', rawPhone: '0790000001', city: 'مدينة', address: 'شارع التجربة' },
  items: [{ id: `i-${id}`, productName: 'منتج تجريبي', quantity: 1, freeQuantity: 0, variantSummary: null }],
  _count: { contactAttempts: 1, notes: 0 },
  risk: null,
  ...over,
});

let work: Row[];
let sent: { url: string; method: string; body?: string }[];
/** What the confirmation door answers: null = «ok», an Error = the refusal it throws. */
let confirmationAnswers: Error | null;
/** The PATCH of the inline editor: every call is parked here until the test lets it go. */
let patches: { url: string; body: Record<string, unknown>; release: (status: number) => void }[];
/** When set, the desk's re-read (`GET /api/confirmation/mine`) waits for it — the door is ~55 queries on the real server. */
let mineGate: Promise<void> | null;

const fakeResponse = (status: number) => {
  const res = { ok: status >= 200 && status < 300, status, json: async () => (status === 409 ? { code: 'VERSION_CONFLICT' } : {}), clone: () => res };
  return res;
};

beforeEach(() => {
  vi.clearAllMocks();
  phone.value = true;
  address.value = '';
  permissions.value = [...AGENT_KEYS];
  clock.now = 1_800_000_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock.now);
  window.localStorage.clear();
  work = [row('1'), row('2')];
  sent = [];
  patches = [];
  mineGate = null;
  confirmationAnswers = null;
  apiFetch.mockImplementation((url: string, init?: { method?: string; body?: string }) => {
    if ((init?.method ?? 'GET') !== 'PATCH') return Promise.resolve(fakeResponse(200));
    return new Promise((resolve) => {
      patches.push({ url, body: JSON.parse(init?.body ?? '{}'), release: (status) => resolve(fakeResponse(status)) });
    });
  });
  apiJson.mockImplementation(async (url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET';
    if (url.startsWith('/api/confirmation/mine')) {
      if (mineGate) await mineGate;
      return {
        leadDays: 2,
        waitingLater: 0,
        noAnswerLimit: 3,
        dialCode: '962',
        serverNow: new Date(clock.now).toISOString(),
        work,
        noAnswer: [],
        closedToday: [],
        confirmed: { day: '2027-01-15', q: '', page: 1, pageSize: 25, total: 0, pages: 1, rows: [] },
      };
    }
    if (url === '/api/confirmation/queue') return { waiting: 5, owned: { total: 2, withoutAttempt: 0, heldForHer: 0 }, caps: { withoutAttempt: 3, total: 10 }, leadDays: 2, canPull: true, refusal: null, autoReleased: 0, orders: null };
    if (url === '/api/confirmation/shughli') {
      return {
        attendance: { state: 'IN', since: '2027-01-15T07:05:00.000Z' },
        workHours: { from: '10:00', to: '18:00', restToday: false },
        noAnswerHour: { kind: 'OWN', from: '14:00', to: '15:00' },
        winbackHour: { kind: 'BY_TURN' },
        mode: 'RULES',
        manualSubMode: 'SUPERVISOR_ASSIGNS',
        pace: { used: 1, perHour: 40, windowMinutes: 60 },
        today: { pulled: 2, confirmed: 0, confirmedOfPulled: 0, noAnswer: 0, postponed: 0, cancelled: 0, rate: 0 },
        winbackOrderIds: [],
        why: {},
        winbackListCount: 0,
      };
    }
    if (url === '/api/settings/messages') return { templates: [] };
    if (url === '/api/call-helper/device') return { paired: false, deviceName: null };
    if (url.endsWith('/contact-attempts') && method === 'GET') return { attempts: [] };
    if (url.endsWith('/intake-flags')) return { duplicateOf: null, suspectNumber: false, windowHours: 24 };
    if (url.endsWith('/duplicate-suspect')) return { suspect: false, twins: [], windowMinutes: 10 };
    if (url.endsWith('/timeline')) return { events: [] };
    sent.push({ url, method, body: init?.body });
    if (url.endsWith('/confirmation') && confirmationAnswers) throw confirmationAnswers;
    return { ok: true };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const draw = async () => {
  const view = render(<ConfirmationMineScreen layout="shughli" />);
  await waitFor(() => expect(view.container.querySelector('[data-shughli]')).toBeTruthy(), { timeout: 20_000 });
  return view;
};
const active = () => document.querySelector('[data-active-order]') as HTMLElement;
const card = () => within(active());
const press = (name: string | RegExp) => fireEvent.click(card().getByRole('button', { name }));
const posts = (suffix: string) => sent.filter((s) => s.url.endsWith(suffix) && s.method === 'POST');
const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
};


describe('«شغلي»: what she chose when the door says no, and what she typed when the card goes away', () => {
  it('7 · a rejection the door refuses keeps the reason and the note she chose (the twin of 4)', async () => {
    confirmationAnswers = Object.assign(new Error('عدّل هذا الطلبَ شخصٌ آخر قبلك — أعد تحميل الصفحة ثم احفظ'), { status: 409, code: 'VERSION_CONFLICT' });
    await draw();
    press('العميل رفض');
    const panel = within(card().getByRole('group', { name: 'سبب الرفض' }));
    fireEvent.click(panel.getAllByRole('button').find((b) => b.getAttribute('aria-pressed') === 'false')!);
    fireEvent.change(panel.getByLabelText('تفاصيل (اختياري)'), { target: { value: 'قال ما بدو' } });
    fireEvent.click(panel.getByRole('button', { name: 'ألغِ الطلب' }));
    await waitFor(() => expect(posts('/confirmation')).toHaveLength(1));
    await settle();
    const still = card().queryByRole('group', { name: 'سبب الرفض' });
    expect(still).not.toBeNull();
    expect((within(still!).getByLabelText('تفاصيل (اختياري)') as HTMLInputElement).value).toBe('قال ما بدو');
  });

  it('8 · the postponement panel closes when the door takes it — and not before', async () => {
    await draw();
    press('تأجيل');
    const panel = within(card().getByRole('group', { name: 'موعد التأجيل' }));
    fireEvent.click(panel.getByRole('button', { name: 'احفظ التأجيل' }));
    await waitFor(() => expect(posts('/confirmation')).toHaveLength(1));
    await settle();
    expect(card().queryByRole('group', { name: 'موعد التأجيل' })).toBeNull();
  });

  it('9 · what she typed and the timer had not sent is sent when the card goes away (the next order), not dropped', async () => {
    work = [row('1'), row('2')];
    await draw();
    press('تعديل الطلب');
    const note = card().getByLabelText('ملاحظة للمندوب') as HTMLInputElement;
    fireEvent.change(note, { target: { value: 'ملاحظة لم تُرسل بعد' } });
    // No blur and no pause: she confirms at once; the desk moves to order 2 and the card of order 1 is gone.
    work = [row('2')];
    press('تأكيد الطلب');
    await waitFor(() => expect(active().textContent).toContain('ORD-2'));
    await settle();
    await waitFor(() => expect(patches.some((p) => p.url === '/api/orders/1' && p.body.customerNotes === 'ملاحظة لم تُرسل بعد')).toBe(true));
  });

  it('10 · a refusal about holding re-reads the desk and keeps the sentence', async () => {
    await draw();
    work = [row('2')];
    confirmationAnswers = Object.assign(new Error('اسحب الطلب أولاً — لا يمكن العمل على طلب ليس بين يديك'), { status: 403, code: 'NOT_HELD' });
    press('تأكيد الطلب');
    await waitFor(() => expect(active().textContent).toContain('ORD-2'));
    expect(document.body.textContent).toContain('اسحب الطلب أولاً');
  });
});
