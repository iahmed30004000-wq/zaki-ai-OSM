// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { attemptBody, followUpBody } from '@/lib/call-outcome';
import { CALL_PROOF_WORDS } from '@/lib/call-proof-words';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «شغلي» ON A PHONE (the confirmation centre's stage 3), drawn by the real desk with its real card, sheet, contact strip and dialogs.
 *
 *   · one order open at a time, the others one line each;
 *   · pull → «اتصال» → «ما رد»: three taps, through the doors the desk already uses, with the bodies it already sends;
 *   · the grouped buttons keep every gate;
 *   · the three caps and «محجوز لك» on the pull bar; no pull key, or «المشرف بيوزّع» → a notice instead of the button;
 *   · what the desk had is still there; and «طلباتي» (the default layout) is untouched.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { apiJson, phone, clock, permissions, address } = vi.hoisted(() => ({
  apiJson: vi.fn(),
  phone: { value: true },
  clock: { now: 1_800_000_000_000 },
  permissions: { value: [] as string[] },
  address: { value: '' },
}));

const AGENT_KEYS = ['confirmation.work', 'confirmation.pull', 'orders.view', 'orders.contact_log', 'orders.note', 'orders.create', 'confirmation.raise_issue', 'ai.assist'];

vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a), apiFetch: vi.fn() }));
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

import { ConfirmationMineScreen } from './ConfirmationMineScreen';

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
  customer: { id: `c-${id}`, fullName: `زبون ${id}`, phone: '0790000001', rawPhone: '0790000001', city: 'مدينة', address: 'شارع التجربة' },
  items: [{ id: `i-${id}`, productName: 'منتج تجريبي', quantity: 1, freeQuantity: 1, variantSummary: 'أزرق' }],
  _count: { contactAttempts: 1, notes: 0 },
  risk: null,
  ...over,
});

/** The world behind the doors; each test shapes it. */
let work: Row[];
let noAnswer: Row[];
let closedToday: Row[];
let mine: Record<string, unknown>;
let queue: Record<string, unknown>;
let day: Record<string, unknown>;
let afterPull: Row[] | null;
let sent: { url: string; method: string; body?: string }[];

const MY_DAY = {
  attendance: { state: 'IN', since: '2027-01-15T07:05:00.000Z' },
  workHours: { from: '10:00', to: '18:00', restToday: false },
  noAnswerHour: { kind: 'OWN', from: '14:00', to: '15:00' },
  winbackHour: { kind: 'BY_TURN' },
  mode: 'RULES',
  manualSubMode: 'SUPERVISOR_ASSIGNS',
  pace: { used: 7, perHour: 40, windowMinutes: 60 },
  today: { pulled: 10, confirmed: 5, confirmedOfPulled: 4, noAnswer: 3, postponed: 1, cancelled: 1, rate: 40 },
  winbackOrderIds: [],
  why: {},
  winbackListCount: 2,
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
  noAnswer = [row('3', { noAnswerCount: 1, dueWords: 'جاهز الساعة 14:00' })];
  closedToday = [];
  mine = {};
  queue = { waiting: 5, owned: { total: 3, withoutAttempt: 1, heldForHer: 2 }, caps: { withoutAttempt: 3, total: 10 }, leadDays: 2, canPull: true, refusal: null, autoReleased: 0, orders: null };
  day = { ...MY_DAY };
  afterPull = null;
  sent = [];
  apiJson.mockImplementation(async (url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET';
    if (url.startsWith('/api/confirmation/mine')) {
      return {
        leadDays: 2,
        waitingLater: 0,
        noAnswerLimit: 3,
        dialCode: '962',
        serverNow: new Date(clock.now).toISOString(),
        work,
        noAnswer,
        closedToday,
        confirmed: { day: '2027-01-15', q: '', page: 1, pageSize: 25, total: 6, pages: 1, rows: [] },
        ...mine,
      };
    }
    if (url === '/api/confirmation/queue') return queue;
    if (url === '/api/confirmation/shughli') return day;
    if (url === '/api/settings/messages') return { templates: [] };
    if (url === '/api/call-helper/device') return { paired: false, deviceName: null };
    if (url.endsWith('/contact-attempts') && method === 'GET') return { attempts: [] };
    if (url.endsWith('/intake-flags')) return { duplicateOf: null, suspectNumber: false, windowHours: 24 };
    if (url.endsWith('/duplicate-suspect')) return { suspect: false, twins: [], windowMinutes: 10 };
    if (url.endsWith('/timeline')) return { events: [{ id: 'e1', title: 'سحب من الطابور', at: '2027-01-15T07:00:00.000Z', actorName: 'باء' }] };
    sent.push({ url, method, body: init?.body });
    if (url.endsWith('/contact-attempts')) return { autoClosed: false, noAnswerCount: 1 };
    if (url === '/api/confirmation/pull') {
      if (afterPull) work = afterPull;
      return { ok: true };
    }
    return { ok: true };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const draw = async () => {
  const view = render(<ConfirmationMineScreen layout="shughli" />);
  // The layout is its own chunk: the first draw of the file compiles it.
  await waitFor(() => expect(view.container.querySelector('[data-shughli]')).toBeTruthy(), { timeout: 20_000 });
  return view;
};
const active = () => document.querySelector('[data-active-order]') as HTMLElement;
const card = () => within(active());
const press = (name: string | RegExp, within_: ReturnType<typeof within> = card()) => fireEvent.click(within_.getByRole('button', { name }));
const bar = () => within(screen.getByRole('region', { name: 'سحب طلب جديد' }));
const posts = (suffix: string) => sent.filter((s) => s.url.endsWith(suffix) && s.method === 'POST');
const outcomes = () => posts('/contact-attempts').filter((s) => !s.body!.includes('OPENED'));
const button = (name: string | RegExp) => card().getByRole('button', { name }) as HTMLButtonElement;

describe('one order open, the others a line each', () => {
  it('draws one card; the others she holds are rows under «كمان بإيدي», and a row opens its order', async () => {
    await draw();
    expect(document.querySelectorAll('[data-active-order]')).toHaveLength(1);
    expect(active().textContent).toContain('ORD-1');
    const also = within(screen.getByRole('region', { name: 'كمان بإيدي' }));
    expect(also.getByRole('button', { name: /ORD-2/ }).textContent).toContain('افتحيه');
    fireEvent.click(also.getByRole('button', { name: /ORD-2/ }));
    expect(active().textContent).toContain('ORD-2');
    expect(document.querySelectorAll('[data-active-order]')).toHaveLength(1);
  });

  it('the first look: status, number, customer and city, goods with the gift and the variant, price, «اتصال», the outcomes', async () => {
    await draw();
    const text = active().textContent!;
    for (const needle of ['ORD-1', 'زبون 1', 'مدينة', 'منتج تجريبي × 1', '(+1 هدية)', 'أزرق', 'تأكيد الطلب', 'تفاصيل وتعديل']) expect(text).toContain(needle);
    expect(card().getByTitle('اتصال')).toBeTruthy();
    // Details are shut: the street is not on the first look.
    expect(text).not.toContain('شارع التجربة');
  });

  it('«تفاصيل وتعديل» holds the numbers, the address, the source, the window, the notes and the journey — with no colleague’s name', async () => {
    day = { ...MY_DAY, why: { '1': 'سحبتيه: طلب جديد' } };
    await draw();
    await waitFor(() => expect(apiJson).toHaveBeenCalledWith('/api/confirmation/shughli'));
    press('تفاصيل وتعديل');
    expect(active().textContent).toContain('شارع التجربة');
    expect(active().textContent).toContain('المتجر');
    expect(button('افتح وعدّل').disabled).toBe(false);
    await waitFor(() => expect(active().textContent).toContain('سحب من الطابور'));
    expect(active().textContent).toContain('سحبتيه: طلب جديد');
    expect(active().textContent).not.toContain('باء');
    expect(active().querySelector('[data-notes="true"]')).toBeTruthy();
  });

  it('a customer who ordered before shows «طلبات سابقة (n)»; a risk tier shows the «% مرتجع» figure', async () => {
    work = [row('1', { previousOrders: 3, risk: { tier: 'HIGH', returnRate: 0.5, orders: 4, returns: 2, requiresPrepaymentOrApproval: true } })];
    await draw();
    expect(active().textContent).toContain('طلبات سابقة');
    expect(active().textContent).toContain('50% مرتجع من 4 طلب');
    expect(active().textContent).toContain('يتطلب دفعاً مسبقاً');
  });
});

describe('pull → call → no-answer: three taps', () => {
  it('the pulled order becomes the open one; «اتصال» opens the sheet; «ما رد» sends the desk’s own line', async () => {
    work = [row('1')];
    noAnswer = [];
    await draw();
    afterPull = [row('1'), row('9', { claimedAt: '2027-01-15T09:00:00.000Z', _count: { contactAttempts: 0, notes: 0 } })];
    // 1
    fireEvent.click(await bar().findByRole('button', { name: 'اسحبي الطلب التالي' }));
    await waitFor(() => expect(active().textContent).toContain('ORD-9'));
    // 2
    fireEvent.click(card().getByTitle('اتصال'));
    // 3
    const sheet = within(screen.getByRole('dialog', { name: 'شو صار؟' }));
    fireEvent.click(sheet.getByRole('button', { name: 'ما رد' }));
    clock.now += 6_000;
    await waitFor(() => expect(outcomes()).toHaveLength(1), { timeout: 4_000 });
    expect(outcomes()[0]).toMatchObject({ url: '/api/orders/9/contact-attempts', body: attemptBody('PHONE', 'NO_ANSWER') });
  });

  it('the call tracker shows the call’s number and start under the contact row', async () => {
    await draw();
    fireEvent.click(card().getByTitle('اتصال'));
    await waitFor(() => expect(active().querySelector('[data-call-tracker]')).toBeTruthy());
    expect(active().querySelector('[data-call-tracker]')!.textContent).toMatch(/اتصال 1.*بلّش.*مرّ 0:00/);
  });
});

describe('the grouped buttons keep the desk’s gates', () => {
  it('no attempt yet: confirm, postpone, follow-up and «العميل أجاب» are shut; «العميل رفض» opens with the talking reasons shut', async () => {
    work = [row('1', { _count: { contactAttempts: 0, notes: 0 } })];
    await draw();
    for (const name of ['تأكيد الطلب', 'تأجيل', 'متابعة']) expect(button(name).disabled, name).toBe(true);
    press('غير هيك');
    expect(button('العميل أجاب').disabled).toBe(true);
    press('العميل رفض');
    const reasons = within(card().getByRole('group', { name: 'سبب الرفض' }));
    expect((reasons.getByRole('button', { name: 'السعر مرتفع' }) as HTMLButtonElement).disabled).toBe(true);
    expect((reasons.getByRole('button', { name: /مكرر|مكرّر/ }) as HTMLButtonElement).disabled).toBe(false);
    // «لا يرد» with the proof off is open, exactly as the card has it.
    expect(button('لا يرد').disabled).toBe(false);
  });

  it('the call proof shuts «لا يرد» · «مشغول» · «مغلق» and «رقم خاطئ», and says why', async () => {
    mine = { callProofOn: true };
    work = [row('1', { callProof: { state: 'NO_OPENED', unlocksAtMs: null } })];
    await draw();
    for (const name of ['لا يرد', 'مشغول', 'مغلق']) expect(button(name).disabled, name).toBe(true);
    expect(active().textContent).toContain(CALL_PROOF_WORDS.noOpened);
    press('غير هيك');
    expect(button('رقم خاطئ').disabled).toBe(true);
  });

  it('no governorate: no confirmation, and the select that opens it is on the card', async () => {
    work = [row('1', { regionId: null, region: null })];
    await draw();
    expect(button('تأكيد الطلب').disabled).toBe(true);
    expect(active().textContent).toContain('المحافظة — لازم قبل التأكيد');
  });

  it('no card has «إدخال إشكال» any more — a store order or a moderator’s (P3: the wrong number is marked by the door, not typed)', async () => {
    await draw();
    press('غير هيك');
    expect(card().queryByRole('button', { name: 'إدخال إشكال' })).toBeNull();
    cleanup();
    work = [row('1', { moderatorId: 'm1', moderator: { id: 'm1', name: 'جيم' } })];
    await draw();
    press('غير هيك');
    expect(card().queryByRole('button', { name: 'إدخال إشكال' })).toBeNull();
  });

  it('without `orders.contact_log` there is no contact row and no «ما ردّ» button — as the card', async () => {
    permissions.value = AGENT_KEYS.filter((k) => k !== 'orders.contact_log');
    await draw();
    expect(card().queryByTitle('اتصال')).toBeNull();
    expect(card().queryByRole('button', { name: 'لا يرد' })).toBeNull();
  });

  it('an order closed today is read only: no press', async () => {
    work = [];
    noAnswer = [];
    closedToday = [row('7', { noAnswerCount: 3 })];
    await draw();
    expect(document.querySelector('[data-active-order]')).toBeNull();
    press(/قوايمي/, within(document.body));
    fireEvent.click(screen.getByRole('button', { name: /ORD-7/ }));
    expect(active().textContent).toContain('للقراءة فقط');
    expect(card().queryByRole('button', { name: 'تأكيد الطلب' })).toBeNull();
    expect(card().queryByTitle('اتصال')).toBeNull();
  });
});

describe('each outcome goes through the door the desk and the order window already use', () => {
  it.each([
    ['لا يرد', 'NO_ANSWER'],
    ['مشغول', 'BUSY'],
    ['مغلق', 'UNREACHABLE'],
  ])('«%s» writes one %s line', async (name, result) => {
    await draw();
    press(name);
    await waitFor(() => expect(outcomes()).toHaveLength(1));
    expect(outcomes()[0].body).toBe(attemptBody('PHONE', result));
  });

  it('«تأكيد الطلب»: the confirm door at the card’s version', async () => {
    await draw();
    press('تأكيد الطلب');
    await waitFor(() => expect(posts('/confirmation')).toHaveLength(1));
    expect(JSON.parse(posts('/confirmation')[0].body!)).toEqual({ action: 'confirm', expectedVersion: 4 });
  });

  it('«تأجيل» opens in place and sends the dialog’s own body', async () => {
    await draw();
    press('تأجيل');
    const panel = within(card().getByRole('group', { name: 'موعد التأجيل' }));
    fireEvent.change(panel.getByLabelText('تاريخ المعاودة'), { target: { value: '2027-01-20' } });
    fireEvent.click(panel.getByRole('button', { name: 'احفظ التأجيل' }));
    await waitFor(() => expect(posts('/confirmation')).toHaveLength(1));
    expect(posts('/confirmation')[0].body).toBe(
      followUpBody({ at: new Date('2027-01-20T10:00:00'), reason: 'POSTPONED', preferredTime: 'صباحاً (9-12)', note: '', expectedVersion: 4 })
    );
  });

  it('«متابعة» sends the same door with the follow-up reason she picked', async () => {
    await draw();
    press('متابعة');
    const panel = within(card().getByRole('group', { name: 'سبب المتابعة وموعدها' }));
    fireEvent.click(panel.getByRole('button', { name: 'تعذر التأكيد' }));
    fireEvent.click(panel.getByRole('button', { name: 'احفظ المتابعة' }));
    await waitFor(() => expect(posts('/confirmation')).toHaveLength(1));
    expect(JSON.parse(posts('/confirmation')[0].body!)).toMatchObject({ action: 'schedule_follow_up', followUpReason: 'FAILED_CONFIRMATION', expectedVersion: 4 });
  });

  it('«العميل رفض»: a reason, then the cancel press; «سبب آخر» waits for its note', async () => {
    await draw();
    press('العميل رفض');
    const panel = within(card().getByRole('group', { name: 'سبب الرفض' }));
    const cancel = () => panel.getByRole('button', { name: 'ألغِ الطلب' }) as HTMLButtonElement;
    expect(cancel().disabled).toBe(true);
    fireEvent.click(panel.getByRole('button', { name: 'سبب آخر' }));
    expect(cancel().disabled).toBe(true);
    fireEvent.click(panel.getByRole('button', { name: 'السعر مرتفع' }));
    fireEvent.click(cancel());
    await waitFor(() => expect(posts('/confirmation')).toHaveLength(1));
    expect(JSON.parse(posts('/confirmation')[0].body!)).toEqual({ action: 'reject', rejectionReason: 'PRICE_TOO_HIGH', expectedVersion: 4 });
  });

  it('«رقم خاطئ»: the line first, then the reasons open with it chosen', async () => {
    await draw();
    press('غير هيك');
    press('رقم خاطئ');
    await waitFor(() => expect(card().getByRole('group', { name: 'سبب الرفض' })).toBeTruthy());
    expect(outcomes().map((s) => s.body)).toEqual([attemptBody('PHONE', 'WRONG_NUMBER')]);
    expect(posts('/confirmation')).toHaveLength(0);
  });

  it('«العميل أجاب»: the line, then the status — the order window’s pair', async () => {
    await draw();
    press('غير هيك');
    press('العميل أجاب');
    await waitFor(() => expect(posts('/confirmation')).toHaveLength(1));
    expect(outcomes().map((s) => s.body)).toEqual([attemptBody('PHONE', 'ANSWERED')]);
    expect(JSON.parse(posts('/confirmation')[0].body!)).toEqual({ action: 'contact_result', result: 'ANSWERED', expectedVersion: 4 });
  });
});

describe('the pull bar', () => {
  it('says the three caps and «محجوز لك», and carries «الزبون رجع رن»', async () => {
    await draw();
    await waitFor(() => expect(screen.getByRole('region', { name: 'سحب طلب جديد' }).textContent).toContain('سحبات آخر ساعة 7 / 40'));
    const text = screen.getByRole('region', { name: 'سحب طلب جديد' }).textContent!;
    expect(text).toContain('بإيدك 3 / 10');
    expect(text).toContain('2 محجوز لك');
    expect(text).toContain('بلا محاولة 1 / 3');
    expect(bar().getByRole('button', { name: /الزبون رجع رن/ })).toBeTruthy();
  });

  it('names the next bucket only when the server sends it', async () => {
    queue = { ...queue, next: { label: 'لا رد المستحق', forced: true, reason: 'ساعتك الإجبارية' } };
    await draw();
    expect(await bar().findByRole('button', { name: 'اسحبي التالي: لا رد المستحق (إجباري)' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'سحب طلب جديد' }).textContent).toContain('ساعتك الإجبارية');
  });

  it('a refusal is the server’s sentence and the button is shut', async () => {
    queue = { ...queue, canPull: false, refusal: { code: 'CAP_TOTAL', message: 'وصلتي للحد' } };
    await draw();
    expect(((await bar().findByRole('button', { name: 'اسحبي الطلب التالي' })) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('region', { name: 'سحب طلب جديد' }).textContent).toContain('وصلتي للحد');
  });

  it('an agent without the pull key: a notice, no button, and the queue door is not asked', async () => {
    permissions.value = AGENT_KEYS.filter((k) => k !== 'confirmation.pull');
    await draw();
    expect(bar().queryByRole('button', { name: /اسحبي/ })).toBeNull();
    expect(screen.getByRole('region', { name: 'سحب طلب جديد' }).textContent).toContain('السحب مش من صلاحياتك');
    expect(apiJson.mock.calls.some((c) => c[0] === '/api/confirmation/queue')).toBe(false);
  });

  it('«المشرف بيوزّع»: the notice stands where the button was', async () => {
    day = { ...MY_DAY, mode: 'MANUAL', manualSubMode: 'SUPERVISOR_ASSIGNS' };
    await draw();
    await waitFor(() => expect(screen.getByRole('region', { name: 'سحب طلب جديد' }).textContent).toContain('المشرفة بتعطيكي الطلبات'));
    expect(bar().queryByRole('button', { name: /اسحبي/ })).toBeNull();
  });

  it('«البنات بيختاروا» swaps the pull button for the queue list with «اسحبيه» (PX5)', async () => {
    day = { ...MY_DAY, mode: 'MANUAL', manualSubMode: 'AGENTS_PICK' };
    await draw();
    await waitFor(() => expect(screen.getByRole('region', { name: 'سحب طلب جديد' }).textContent).toContain('الطابور'));
    expect(bar().queryByRole('button', { name: /اسحبي الطلب التالي|اسحبي التالي/ })).toBeNull();
    expect(screen.getByRole('region', { name: 'سحب طلب جديد' }).textContent).not.toContain('لسا مش بهالشاشة');
  });
});

describe('her header, her lists and her numbers', () => {
  it('status, her hours and work hours', async () => {
    await draw();
    const head = await screen.findByRole('region', { name: 'حالتي' });
    for (const needle of ['على الدوام من', 'ساعة «لا رد»', '14:00 – 15:00', 'حسب الدور', '10:00 – 18:00']) expect(head.textContent).toContain(needle);
  });

  it('«قوايمي», «أكّدتها اليوم», «أرقامي اليوم» are shut cards that show a count or the rate', async () => {
    await draw();
    await waitFor(() => expect(screen.getByRole('button', { name: /أرقامي اليوم/ }).textContent).toContain('التأكيد 40%'));
    expect(screen.getByRole('button', { name: /^قوايمي/ }).textContent).toContain('3');
    expect(screen.getByRole('button', { name: /أكّدتها اليوم/ }).textContent).toContain('6');
    for (const name of [/^قوايمي/, /أكّدتها اليوم/, /أرقامي اليوم/, /المؤجلة/]) {
      expect(screen.getByRole('button', { name }).getAttribute('aria-expanded')).toBe('false');
    }
    expect(screen.queryByTestId('postponed')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^قوايمي/ }));
    expect(screen.getByRole('button', { name: /ORD-3/ }).textContent).toContain('جاهز الساعة 14:00');
    fireEvent.click(screen.getByRole('button', { name: /أرقامي اليوم/ }));
    expect(document.body.textContent).toContain('نسبة التأكيد = اللي أكّدتيه من سحبات اليوم ÷ سحبات اليوم');
    fireEvent.click(screen.getByRole('button', { name: /المؤجلة/ }));
    expect(await screen.findByTestId('postponed')).toBeTruthy();
  });

  it('the old «مؤجلة» address opens that card', async () => {
    address.value = 'tab=postponed';
    await draw();
    expect(await screen.findByTestId('postponed')).toBeTruthy();
  });

  it('the tools: create an order, the assistant; the end-of-day report only for the key its door asks', async () => {
    await draw();
    const tools = within(screen.getByRole('navigation', { name: 'أدوات' }));
    expect(tools.getByRole('button', { name: /إنشاء طلب/ })).toBeTruthy();
    expect(tools.getByRole('button', { name: /المساعد الذكي/ })).toBeTruthy();
    expect(tools.queryByRole('link', { name: 'تقرير نهاية اليوم' })).toBeNull();
  });

  it('search finds an order of hers by its number, and opens it', async () => {
    await draw();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ORD-3' } });
    const result = within(screen.getByRole('region', { name: 'نتيجة البحث' }));
    fireEvent.click(result.getByRole('button', { name: /ORD-3/ }));
    expect(active().textContent).toContain('ORD-3');
  });

  it('a win-back order goes through the win-back slot, whose fallback is the ordinary card with its gates; another order does not', async () => {
    day = { ...MY_DAY, winbackOrderIds: ['1'] };
    const view = await draw();
    await waitFor(() => expect(view.container.querySelector('[data-winback-slot] [data-active-order]')).toBeTruthy());
    expect(button('تأكيد الطلب').disabled).toBe(false);
    fireEvent.click(within(screen.getByRole('region', { name: 'كمان بإيدي' })).getByRole('button', { name: /ORD-2/ }));
    expect(view.container.querySelector('[data-winback-slot]')).toBeNull();
  });

  it('nothing is asked of any rules door, and no mode switch is drawn', async () => {
    await draw();
    await waitFor(() => expect(apiJson).toHaveBeenCalledWith('/api/confirmation/shughli'));
    expect(apiJson.mock.calls.some((c) => String(c[0]).includes('/rules') || String(c[0]).includes('confirmation-center'))).toBe(false);
    expect(document.body.textContent).not.toContain('شغّال هلّق');
  });
});

describe('«طلباتي» with the new flow off is the screen it was', () => {
  it('the default layout draws the tabs, and asks nothing of «شغلي»', async () => {
    const view = render(<ConfirmationMineScreen />);
    await screen.findByText('ORD-1');
    await act(async () => {});
    expect(view.container.querySelector('[data-shughli]')).toBeNull();
    expect(screen.getByRole('tablist', { name: 'طلباتي' })).toBeTruthy();
    expect(apiJson.mock.calls.some((c) => c[0] === '/api/confirmation/shughli')).toBe(false);
  });
});
