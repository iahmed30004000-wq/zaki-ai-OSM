// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * F-48 / A-028 — A PRESS ON ONE ORDER READS THAT ORDER; THE WHOLE DESK IS READ ON OPENING, ON A REFRESH, AND WHEN THE SERVER'S LAYOUT DISAGREES.
 *
 * `act()` used to re-read the desk after every press (`GET /api/confirmation/mine`: every held order, ~55 queries). It asks `?only=<id>` now: the
 * server answers that card plus where each held order sits (`partial`), and the screen patches the card in and takes the layout from the server
 * (`desk-patch.ts`). If any OTHER order sits elsewhere than the screen holds it, the desk is read in full, so no stale card is drawn in a wrong tab.
 * (Harness: «the desk keeps what she chose when a press is refused»; the mine door answers as the real one does.)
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
/** Every GET of the desk, in order. */
let mineReads: string[];
/** When set, what the server says the `work` tab holds (a layout this screen does not hold). */
let layoutOverride: string[] | null;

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
  mineReads = [];
  layoutOverride = null;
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
      mineReads.push(url);
      const only = new URL(url, 'http://x').searchParams.get('only');
      const desk = {
        leadDays: 2,
        waitingLater: 0,
        noAnswerLimit: 3,
        dialCode: '962',
        serverNow: new Date(clock.now).toISOString(),
        noAnswer: [],
        closedToday: [],
        confirmed: { day: '2027-01-15', q: '', page: 1, pageSize: 25, total: 0, pages: 1, rows: [] },
      };
      if (only) {
        // The real door's answer: the one card, and where every held order sits (what `work` is NOW, minus nothing — it is the server's word).
        return { ...desk, work: work.filter((o) => o.id === only), partial: { id: only, work: layoutOverride ?? work.map((o) => o.id), noAnswer: [] } };
      }
      return { ...desk, work };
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
const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
};


describe('«شغلي»: a press on one order', () => {
  it('reads that order — not the desk again — and the next card is the server\'s layout', async () => {
    work = [row('1'), row('2'), row('3')];
    await draw();
    expect(mineReads).toEqual(['/api/confirmation/mine']);
    // The door takes the yes; the server's desk no longer holds order 1.
    work = [row('2'), row('3')];
    press('تأكيد الطلب');
    await waitFor(() => expect(active().textContent).toContain('ORD-2'));
    await settle();
    // ONE more read, and it is the press's: that order alone.
    expect(mineReads).toEqual(['/api/confirmation/mine', '/api/confirmation/mine?only=1']);
  });

  it('the card of the order the press changed is the one the server sent', async () => {
    work = [row('1'), row('2')];
    await draw();
    // The press does not take the order off her desk (a postponement the server keeps in «اتصلي هلّق»): its card comes back changed.
    work = [row('1', { postponeCount: 1, followUpReason: 'العميل طلب بعد الظهر' }), row('2')];
    press('تأجيل');
    const panel = within(card().getByRole('group', { name: 'موعد التأجيل' }));
    fireEvent.click(panel.getByRole('button', { name: 'احفظ التأجيل' }));
    await waitFor(() => expect(mineReads).toContain('/api/confirmation/mine?only=1'));
    await settle();
    expect(mineReads.filter((u) => !u.includes('only='))).toHaveLength(1);
  });

  it('when the server\'s layout holds an order this screen does not (it came since the last read), the whole desk is read', async () => {
    work = [row('1'), row('2')];
    await draw();
    // An order came meanwhile: the server's layout lists 1, 2 and 3; this screen holds 1 and 2 only.
    work = [row('2'), row('3')];
    layoutOverride = ['2', '3'];
    press('تأكيد الطلب');
    await waitFor(() => expect(mineReads.length).toBeGreaterThanOrEqual(3));
    await settle();
    expect(mineReads[1]).toBe('/api/confirmation/mine?only=1');
    // …the very next read is the full one, and the desk now shows what the server holds.
    expect(mineReads[2]).toBe('/api/confirmation/mine');
    await waitFor(() => expect(document.body.textContent).toContain('ORD-3'));
  });
});
