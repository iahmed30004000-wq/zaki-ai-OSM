// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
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

describe('«شغلي»: what she is typing and the outcome she presses', () => {
  it('1 · «تأكيد الطلب» does not leave while her own save of «ملاحظة للمندوب» on the same order is still in flight', async () => {
    await draw();
    expect(active().textContent).toContain('ORD-1');
    press('تعديل الطلب');
    const note = card().getByLabelText('ملاحظة للمندوب') as HTMLInputElement;
    // She types the courier's note and goes straight to the outcome: the field loses the focus (its save starts), then the press lands.
    fireEvent.change(note, { target: { value: 'الطابق التالت — رنّي قبل' } });
    fireEvent.blur(note);
    await settle();
    expect(patches).toHaveLength(1);
    expect(patches[0].url).toBe('/api/orders/1');
    expect(patches[0].body).toMatchObject({ expectedVersion: 4, customerNotes: 'الطابق التالت — رنّي قبل' });

    press('تأكيد الطلب');
    await settle();

    // THE RULE: one order, one version, one writer at a time. Her outcome waits for her own save (and then carries the version it made).
    // TODAY: the confirmation leaves at once with the same `expectedVersion: 4` as the PATCH that is still on its way — the door's
    // version check then refuses whichever of the two arrives second.
    expect(posts('/confirmation').map((p) => JSON.parse(p.body!))).toEqual([]);
  });

  it('5 · her second field does not leave with the version her first save has already used', async () => {
    await draw();
    press('تعديل الطلب');
    const alt = card().getByLabelText('رقم تاني') as HTMLInputElement;
    fireEvent.change(alt, { target: { value: '0790000002' } });
    fireEvent.blur(alt);
    await settle();
    expect(patches).toHaveLength(1);
    expect(patches[0].body).toMatchObject({ expectedVersion: 4, customerAltPhone: '0790000002' });

    // The first save lands (the order is version 5 on the server now); the desk starts re-reading itself, and that read is slow.
    let open: () => void = () => {};
    mineGate = new Promise<void>((resolve) => { open = resolve; });
    work = [row('1', { version: 5 }), row('2')];
    patches[0].release(200);
    await settle();

    // Meanwhile she has moved on to the next field and typed the courier's note.
    const note = card().getByLabelText('ملاحظة للمندوب') as HTMLInputElement;
    fireEvent.change(note, { target: { value: 'اتصل قبل ما توصل' } });
    fireEvent.blur(note);
    await settle();

    // THE RULE: the saves of one order go one after the other, each with the version the one before it made.
    // TODAY: the second PATCH leaves at once with `expectedVersion: 4` again (the closure of the render before the re-read) — the door
    // answers 409 and she reads «ما انحفظ — جرّبي كمان مرة» about a conflict with herself.
    const second = patches[1];
    expect(second === undefined ? 'waited' : second.body.expectedVersion).not.toBe(4);
    open();
    await settle();
  });

  it('2 · the «تعديل الطلب» panel opened on one order is not open on the next one she gets', async () => {
    work = [row('1'), row('2', { _count: { contactAttempts: 0, notes: 0 } })];
    await draw();
    press('تعديل الطلب');
    expect(active().querySelector('[data-inline-edit]')).toBeTruthy();

    // She confirms order 1; the desk re-reads and order 2 (no call logged yet: its edit is shut) is the one in front of her.
    work = [row('2', { _count: { contactAttempts: 0, notes: 0 } })];
    press('تأكيد الطلب');
    await waitFor(() => expect(active().textContent).toContain('ORD-2'));
    await settle();

    // The button that opens the panel is disabled on an order with no logged call (the door refuses its edit with CONTACT_FIRST)…
    expect((card().getByRole('button', { name: 'تعديل الطلب' }) as HTMLButtonElement).disabled).toBe(true);
    // …so the panel must not be standing open on it. TODAY it is: the card keeps its «open» state from the order before.
    expect(active().querySelector('[data-inline-edit]')).toBeNull();
  });

  // Case 3 of the audit proof — F-14 (A-024). The hour itself (D-10) is still the owner's: today it is 10:00, and a same-day postponement is
  // due at 10:00 or an hour from now, whichever is later (`postpone-moment.ts`).
  it('3 · a postponement to TODAY is never sent as a moment that has already passed', async () => {
    clock.now = Date.UTC(2027, 0, 15, 15, 0, 0); // 15:00 on the desk's day — in the store's zone (UTC here), whatever the machine's is
    const view = render(<ConfirmationMineScreen layout="shughli" timeZone="UTC" />);
    await waitFor(() => expect(view.container.querySelector('[data-shughli]')).toBeTruthy(), { timeout: 20_000 });
    press('تأجيل');
    const panel = within(card().getByRole('group', { name: 'موعد التأجيل' }));
    // The date field's floor is today (`min={today}`): the customer said «رنّيلي اليوم المسا».
    fireEvent.change(panel.getByLabelText('تاريخ المعاودة'), { target: { value: '2027-01-15' } });
    const time = panel.getByLabelText('الوقت المفضّل للعميل') as HTMLSelectElement;
    fireEvent.change(time, { target: { value: time.options[time.options.length - 1].value } });
    fireEvent.click(panel.getByRole('button', { name: 'احفظ التأجيل' }));
    await settle();

    // Either nothing is sent (the desk says the day needs an hour that has not passed), or what is sent is in the future.
    // TODAY: `<date>T10:00:00` is sent — 10:00 of the same day, five hours ago — and the door answers «موعد المتابعة يجب أن يكون في المستقبل».
    const moments = posts('/confirmation').map((p) => Date.parse(JSON.parse(p.body!).nextFollowUpAt));
    for (const at of moments) expect(at).toBeGreaterThan(clock.now);
    // F-14: it IS sent (accepted at any hour), and it falls due later today — an hour from now.
    expect(moments).toEqual([clock.now + 60 * 60 * 1000]);
  });

  it('3b · «today» is the STORE\'s day: after its midnight, today is the store\'s date and its postponement is due at the store\'s 10:00', async () => {
    // 22:30 UTC on the 15th = 01:30 on the 16th in the store (UTC+3): the store's today is the 16th, while the UTC date is still the 15th.
    clock.now = Date.UTC(2027, 0, 15, 22, 30, 0);
    const view = render(<ConfirmationMineScreen layout="shughli" timeZone="Asia/Amman" />);
    await waitFor(() => expect(view.container.querySelector('[data-shughli]')).toBeTruthy(), { timeout: 20_000 });
    press('تأجيل');
    const panel = within(card().getByRole('group', { name: 'موعد التأجيل' }));
    fireEvent.change(panel.getByLabelText('تاريخ المعاودة'), { target: { value: '2027-01-16' } });
    fireEvent.click(panel.getByRole('button', { name: 'احفظ التأجيل' }));
    await settle();
    // 10:00 of the 16th in the store = 07:00 UTC — not the browser's 10:00 (UTC here), three hours later.
    expect(posts('/confirmation').map((p) => JSON.parse(p.body!).nextFollowUpAt)).toEqual(['2027-01-16T07:00:00.000Z']);
  });

  it('4 · a postponement the door refuses keeps the date and the note she chose', async () => {
    confirmationAnswers = Object.assign(new Error('عدّل هذا الطلبَ شخصٌ آخر قبلك — أعد تحميل الصفحة ثم احفظ'), { status: 409, code: 'VERSION_CONFLICT' });
    await draw();
    press('تأجيل');
    const panel = within(card().getByRole('group', { name: 'موعد التأجيل' }));
    fireEvent.change(panel.getByLabelText('تاريخ المعاودة'), { target: { value: '2027-01-20' } });
    fireEvent.change(panel.getByLabelText('ملاحظة (اختياري)'), { target: { value: 'مسافر — بيرجع الأربعا' } });
    fireEvent.click(panel.getByRole('button', { name: 'احفظ التأجيل' }));
    await waitFor(() => expect(posts('/confirmation')).toHaveLength(1));
    await settle();

    // The door said no. What she chose must still be in front of her to send again.
    // TODAY: the panel is closed before the answer comes back (`setPanel(null)` then the request), so the date and the note are gone.
    const still = card().queryByRole('group', { name: 'موعد التأجيل' });
    expect(still).not.toBeNull();
    expect((within(still!).getByLabelText('ملاحظة (اختياري)') as HTMLInputElement).value).toBe('مسافر — بيرجع الأربعا');
  });
  it('6 · an order that is no longer hers leaves her screen when the door says so', async () => {
    await draw();
    expect(active().textContent).toContain('ORD-1');
    // Meanwhile the order was released by the idle clock (or moved by the supervisor): the server's desk no longer holds it.
    work = [row('2')];
    confirmationAnswers = Object.assign(new Error('اسحب الطلب أولاً — لا يمكن العمل على طلب ليس بين يديك'), { status: 403, code: 'NOT_HELD' });
    press('تأكيد الطلب');
    await waitFor(() => expect(posts('/confirmation')).toHaveLength(1));
    await settle();

    // THE RULE: a refusal that says «ليس بين يديك» is news about the desk — the desk re-reads itself.
    // TODAY: `act()` re-reads only on success; the card of an order she does not hold stays in front of her with every button live
    // (the desk has no timer of its own), and each press gets the same refusal.
    expect(active().textContent).not.toContain('ORD-1');
  });
});
