// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «الطلبات الجديدة» WITHOUT THE ENDLESS LIST (P6, the queue screen; Ahmed: «القائمة اللانهائية بدها تنشال»).
 *
 *  1. On arrival the supervisor sees the numbers and one CLOSED section per basket — no order row, and no request for rows.
 *  2. A card of the numbers opens ITS basket only (one request, `basket=<its key>`); «عليها إشكال» goes to the issues screen and reads no basket.
 *  3. An opened basket draws at most ONE page of rows — the owner's page size, the server's word — with the page bar («صفحة 1 من 21»); a turn asks for that page and draws
 *     that page, never both. A door that sent a hundred rows anyway still draws one page.
 *  4. The search and the status filter go to the door (and start again at page one); a closed section holds none of it.
 *  5. The screen never maps the queue's `orders` any more (the list is gone from the source).
 *  6. A phone and a desk draw the same sections (the rows are the kit's table/cards; the headers are 44px buttons).
 * Blockers: no money, no order creation, no migration, no write — the door is a read.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { api, push, phone } = vi.hoisted(() => ({ api: vi.fn(), push: vi.fn(), phone: { value: true } }));

const SUPERVISOR = { id: 'sup', name: 'مشرفة', role: 'CONFIRMATION_SUPERVISOR', status: 'ACTIVE', permissions: ['confirmation.supervise', 'confirmation.issues'] };

vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push, replace: vi.fn() }), usePathname: () => '/confirmation/queue' }));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ locale: 'ar', t: {}, currentUser: SUPERVISOR }) }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => phone.value }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn(), warn: vi.fn() }) }));
vi.mock('@/components/orders/OrderRef', () => ({ OrderRef: ({ number }: { number: string }) => <span data-order>{number}</span> }));
vi.mock('@/hooks/useLiveRefresh', () => ({
  useLiveRefresh: (load: () => Promise<unknown>, opts?: { initial?: boolean }) => {
    const latest = React.useRef(load);
    latest.current = load;
    React.useEffect(() => {
      if (opts?.initial !== false) void latest.current();
    }, []);
  },
}));

import { ConfirmationQueueScreen } from '@/components/screens/ConfirmationQueueScreen';
import { basketCards } from './QueueBaskets';

const PAGE_SIZE = 25;
const TOTAL = 507;

const QUEUE = {
  waiting: 507, owned: { total: 0, withoutAttempt: 0 }, caps: { withoutAttempt: 10, total: 300 }, leadDays: 2, canPull: false,
  refusal: { code: 'NOT_YOUR_DESK', message: 'حسابك للمشرفة' }, autoReleased: 0, supervise: true, orders: null,
  waitingOnADate: 67, openIssues: 9,
  waitingPlan: {
    parts: [
      { key: 'fresh', label: 'جديد', hint: 'ما حدا اتصل فيه', value: 120 },
      { key: 'promise', label: 'وعد وصل', hint: 'الزبون طلب نكلمو وحان موعده', value: 4 },
      { key: 'retry', label: 'إعادة حان موعدها', hint: 'حان وقت المحاولة التانية', value: 100 },
      { key: 'rest', label: 'الباقي', hint: 'الأقدم أول', value: 283 },
    ],
    rule: 'قاعدة',
  },
};

const rowsFor = (basket: string, page: number, n = PAGE_SIZE) =>
  Array.from({ length: n }, (_, i) => ({
    id: `${basket}-${page}-${i}`, orderNumber: `ORD-${basket}-${page}-${i}`, confirmationStatus: 'NEW', postponeCount: 0, reservedFor: null,
    customer: { fullName: `زبون ${i}`, city: 'عمّان' },
  }));

let doorRows: (basket: string, page: number) => unknown[] = (b, p) => rowsFor(b, p);
const door = () => api.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/api/confirmation/queue/orders?'));
const params = (u: string) => new URL(`http://x${u}`).searchParams;

beforeEach(() => {
  vi.clearAllMocks();
  phone.value = true;
  doorRows = (b, p) => rowsFor(b, p);
  api.mockImplementation(async (url: string) => {
    if (url === '/api/confirmation/queue') return QUEUE;
    if (url === '/api/confirmation/health') return { enabled: false };
    if (url.startsWith('/api/confirmation/queue/orders?')) {
      const q = params(url);
      const page = Number(q.get('page') ?? '1');
      return { basket: q.get('basket'), pagination: { total: TOTAL, page, limit: PAGE_SIZE, totalPages: Math.ceil(TOTAL / PAGE_SIZE) }, rows: doorRows(q.get('basket')!, page) };
    }
    throw new Error(`unexpected ${url}`);
  });
});
afterEach(cleanup);

const draw = async () => {
  render(<ConfirmationQueueScreen />);
  await screen.findByLabelText('سلال الطلبات');
};
/** The orders on screen: the kit draws a table AND cards from one description, so rows are counted by number, once each. */
const orderNumbers = () => new Set(Array.from(document.querySelectorAll('[data-order]')).map((e) => e.textContent));
const sectionOf = (key: string) => document.querySelector(`[data-basket="${key}"]`) as HTMLElement;

describe('arrival', () => {
  it('the baskets, each closed with its count — not one order row, not one request for rows', async () => {
    await draw();
    const keys = Array.from(document.querySelectorAll('[data-basket]')).map((e) => e.getAttribute('data-basket'));
    expect(keys).toEqual(['fresh', 'promise', 'retry', 'rest', 'postponed']);
    for (const k of keys) expect(within(sectionOf(k!)).getAllByRole('button')[0].getAttribute('aria-expanded')).toBe('false');
    expect(orderNumbers().size).toBe(0);
    expect(door()).toEqual([]);
  });

  it('the cards of the numbers are the baskets’ doors; «ما حدا اتصل فيه» etc. are still said', async () => {
    await draw();
    expect(screen.getByRole('button', { name: 'افتح سلة جديد (120)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'افتح سلة مؤجَّلة (67)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'افتح سلة عليها إشكال (9)' })).toBeTruthy();
  });
});

describe('a card opens its own basket', () => {
  it('«جديد»: one request, for `fresh`, and the other sections stay closed', async () => {
    await draw();
    fireEvent.click(screen.getByRole('button', { name: 'افتح سلة جديد (120)' }));
    await waitFor(() => expect(orderNumbers().size).toBeGreaterThan(0));
    expect(door()).toHaveLength(1);
    expect(params(door()[0]).get('basket')).toBe('fresh');
    for (const k of ['promise', 'retry', 'rest', 'postponed']) {
      expect(within(sectionOf(k)).getAllByRole('button')[0].getAttribute('aria-expanded')).toBe('false');
    }
  });

  it('«مؤجَّلة» opens the postponed basket', async () => {
    await draw();
    fireEvent.click(screen.getByRole('button', { name: 'افتح سلة مؤجَّلة (67)' }));
    await waitFor(() => expect(door()).toHaveLength(1));
    expect(params(door()[0]).get('basket')).toBe('postponed');
  });

  it('«عليها إشكال» goes to the issues screen and reads no basket', async () => {
    await draw();
    fireEvent.click(screen.getByRole('button', { name: 'افتح سلة عليها إشكال (9)' }));
    expect(push).toHaveBeenCalledWith('/confirmation/issues');
    expect(door()).toEqual([]);
  });

  it('a header toggles its own section, and closing it takes the rows off the screen', async () => {
    await draw();
    const header = within(sectionOf('retry')).getAllByRole('button')[0];
    fireEvent.click(header);
    await waitFor(() => expect(orderNumbers().size).toBeGreaterThan(0));
    expect(params(door()[0]).get('basket')).toBe('retry');
    fireEvent.click(header);
    expect(orderNumbers().size).toBe(0);
  });
});

describe('one page, never the list', () => {
  it('507 orders, 25 drawn — and «صفحة 1 من 21» says where the rest is', async () => {
    await draw();
    fireEvent.click(screen.getByRole('button', { name: 'افتح سلة جديد (120)' }));
    await waitFor(() => expect(orderNumbers().size).toBe(PAGE_SIZE));
    expect(screen.getByText(/صفحة 1 من 21/)).toBeTruthy();
    expect(orderNumbers().size).toBeLessThanOrEqual(PAGE_SIZE);
  });

  it('turning the page draws the next 25 — the first 25 are gone, never 50', async () => {
    await draw();
    fireEvent.click(screen.getByRole('button', { name: 'افتح سلة جديد (120)' }));
    await waitFor(() => expect(orderNumbers().size).toBe(PAGE_SIZE));
    fireEvent.click(screen.getByRole('button', { name: 'الصفحة التالية' }));
    await waitFor(() => expect(Array.from(orderNumbers())[0]).toContain('fresh-2-'));
    expect(orderNumbers().size).toBe(PAGE_SIZE);
    expect(Array.from(orderNumbers()).some((n) => String(n).includes('fresh-1-'))).toBe(false);
    expect(params(door().at(-1)!).get('page')).toBe('2');
  });

  it('a door that sent a hundred rows anyway still draws one page', async () => {
    doorRows = (b, p) => rowsFor(b, p, 100);
    await draw();
    fireEvent.click(screen.getByRole('button', { name: 'افتح سلة جديد (120)' }));
    await waitFor(() => expect(orderNumbers().size).toBeGreaterThan(0));
    expect(orderNumbers().size).toBe(PAGE_SIZE);
  });

  it('even with every basket open, each draws one page (4 × 25 at most, never 507)', async () => {
    await draw();
    for (const k of ['fresh', 'promise', 'retry', 'rest', 'postponed']) fireEvent.click(within(sectionOf(k)).getAllByRole('button')[0]);
    await waitFor(() => expect(door()).toHaveLength(5));
    await waitFor(() => expect(orderNumbers().size).toBe(5 * PAGE_SIZE));
    expect(orderNumbers().size).toBeLessThan(TOTAL);
  });
});

describe('search and status', () => {
  it('typing sends `q` to the door for that basket, from page one', async () => {
    await draw();
    fireEvent.click(screen.getByRole('button', { name: 'افتح سلة جديد (120)' }));
    await waitFor(() => expect(orderNumbers().size).toBe(PAGE_SIZE));
    fireEvent.change(screen.getByPlaceholderText(/بحث برقم الطلب/), { target: { value: 'ORD-77' } });
    await waitFor(() => expect(params(door().at(-1)!).get('q')).toBe('ORD-77'), { timeout: 2000 });
    expect(params(door().at(-1)!).get('page')).toBe('1');
    expect(params(door().at(-1)!).get('basket')).toBe('fresh');
  });

  it('the status filter sends `status`', async () => {
    await draw();
    fireEvent.click(screen.getByRole('button', { name: 'افتح سلة جديد (120)' }));
    await waitFor(() => expect(orderNumbers().size).toBe(PAGE_SIZE));
    fireEvent.change(screen.getByLabelText('الحالة'), { target: { value: 'NO_ANSWER' } });
    await waitFor(() => expect(params(door().at(-1)!).get('status')).toBe('NO_ANSWER'), { timeout: 2000 });
  });
});

describe('the cards, pure', () => {
  it('the plan on: the four parts by key, then the postponed', () => {
    expect(basketCards(QUEUE).map((c) => [c.key, c.value])).toEqual([['fresh', 120], ['promise', 4], ['retry', 100], ['rest', 283], ['postponed', 67]]);
  });
  it('the plan off: fresh · returned · due (only when there are some) · postponed', () => {
    expect(basketCards({ waitingNew: 5, waitingReturned: 417, waitingDue: 0, waitingOnADate: 0 }).map((c) => c.key)).toEqual(['fresh', 'returned']);
    expect(basketCards({ waitingNew: 5, waitingReturned: 417, waitingDue: 3, waitingOnADate: 2 }).map((c) => c.key)).toEqual(['fresh', 'returned', 'due', 'postponed']);
  });
});

describe('the source', () => {
  const SCREEN = readFileSync(join(process.cwd(), 'src/components/screens/ConfirmationQueueScreen.tsx'), 'utf8');
  it('the screen no longer maps the queue’s `orders` — the endless list is gone', () => {
    expect(SCREEN).not.toMatch(/data\.orders/);
    expect(SCREEN).not.toMatch(/<Rows\b/);
  });
  it('the headers are 44px buttons, and a desk and a phone draw the same sections', async () => {
    const src = readFileSync(join(process.cwd(), 'src/components/confirmation/queue/QueueBaskets.tsx'), 'utf8');
    expect(src).toContain('min-h-11');
    for (const isPhone of [true, false]) {
      phone.value = isPhone;
      await draw();
      expect(document.querySelectorAll('[data-basket]')).toHaveLength(5);
      cleanup();
    }
  });
});
