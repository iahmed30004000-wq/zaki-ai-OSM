// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * THE ROW'S ACTIONS ARE REGROUPED — SHAPE ONLY. «استلم» and «رفض / ملغى» sit side by side on one line that never wraps; «استلم جزءاً»,
 * «تحويل» and «ملاحظة» wait behind one «⋯». The SAME buttons exist on the SAME conditions as before (hasDeliverBox for the three
 * outcome buttons, `acts.transfer` for «تحويل», the note always), on the desk's table and on the phone's cards alike.
 */
const { api, confirm, phone } = vi.hoisted(() => ({
  api: vi.fn(),
  confirm: vi.fn<(options: { title: string; body?: string; confirmLabel?: string }) => Promise<boolean>>(async () => true),
  phone: { value: false },
}));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a), apiFetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/ops/tracking',
}));
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => async () => null, useConfirm: () => (o: never) => confirm(o), useTell: () => async () => undefined }));
vi.mock('@/components/screens/tracking/TransferDialog', () => ({ TransferDialog: () => null }));
vi.mock('@/components/screens/tracking/CollectDialog', () => ({ CollectDialog: () => null }));
vi.mock('@/components/screens/tracking/DeliverDialog', () => ({ DeliverDialog: () => null }));
vi.mock('@/components/screens/tracking/WriteOffDialog', () => ({ WriteOffDialog: () => null }));
vi.mock('@/hooks/useMayOpen', () => ({ useMayOpen: () => () => true }));
vi.mock('@/hooks/useIsPhone', () => ({ useIsPhone: () => phone.value }));

import { TrackingScreen } from '@/components/screens/TrackingScreen';

configure({ asyncUtilTimeout: 8000 });
// Each test draws the whole screen twice over (the desk's table and the phone's cards) in jsdom: on a loaded machine that is slow, not wrong.
vi.setConfig({ testTimeout: 60000 });

const P1 = '11111111-1111-4111-8111-111111111111';
const NO_TASKS = { CANCELLED: 0, CHANGED: 0, FAILED: 0, RETURNING: 0, LATE: 0, NO_BARCODE: 0, COLLECT: 0 };
const SAID_COUNTS = { DELIVERED: 4, PARTIALLY_DELIVERED: 1, RETURNED: 0, CANCELLED: 0, FAILED_DELIVERY: 1 };

const word = (status: string, label: string) => ({ status, label, note: null, at: '2026-11-09T10:00:00.000Z', ageMinutes: 120 });
const DELIVERED_WORD = word('DELIVERED', 'تم التوصيل');
const parcel = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  orderNumber: `ORD-${id}`,
  merchantRef: null,
  trackingNumber: `TRK-${id}`,
  shippingStatus: 'SHIPPED',
  collectionStatus: 'NOT_APPLICABLE',
  settlementStatus: 'NOT_APPLICABLE',
  daysInTransit: 4,
  lateThresholdDays: 3,
  late: true,
  totalAmount: 40,
  currency: 'JOD',
  deliveryFailureReason: null,
  customer: { fullName: 'سارة', phone: '0790000000', city: 'عمّان' },
  region: { name: 'عمّان' },
  deliveryProvider: { id: P1, name: 'الباشا', kind: 'COMPANY' },
  expectedCollection: 37.5,
  _count: { deliveryAttempts: 0, notes: 0 },
  alert: null,
  courierSaid: null,
  ...over,
});
/** A parcel the company calls delivered. */
const said = (id: string, over: Record<string, unknown> = {}) => parcel(id, { courierSaid: DELIVERED_WORD, ...over });
/** A delivered parcel with money waiting: the other kind of box. */
const owed = (id: string) => parcel(id, { shippingStatus: 'DELIVERED', settlementStatus: 'PENDING_COLLECTION', collectionStatus: 'PENDING_COLLECTION', late: false, daysInTransit: 2 });

let rows: ReturnType<typeof parcel>[];
let acts: Record<string, boolean> | undefined;
let access: { money: boolean; returns: boolean; collect: boolean };
let answer: unknown;
let posts: { url: string; body: unknown }[];

const listAnswer = () => ({
  count: rows.length,
  orders: rows,
  lateCount: 0,
  dialCode: '962',
  pagination: { total: rows.length, page: 1, limit: 25, totalPages: 1 },
  facts: { total: rows.length, tasks: { ...NO_TASKS, COLLECT: rows.filter((r) => r.shippingStatus === 'DELIVERED').length }, lateCount: 0, notLate: 0, couriers: [{ id: P1, name: 'الباشا', count: rows.length }], regions: [], ages: { fresh: 1, few: 0, week: 0, old: 0 }, said: SAID_COUNTS },
  applied: {},
  capped: false,
  access,
  ...(acts ? { acts } : {}),
});
const gets = () => api.mock.calls.filter((c) => !(c[1] && (c[1] as RequestInit).method));

beforeEach(() => {
  vi.clearAllMocks();
  phone.value = false;
  confirm.mockImplementation(async () => true);
  rows = [];
  acts = { deliver: true, transfer: true, writeOff: true };
  access = { money: true, returns: true, collect: false };
  posts = [];
  answer = { results: [], delivered: 0, refused: 0 };
  api.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posts.push({ url, body: JSON.parse(String(init.body)) });
      if (answer instanceof Error) throw answer;
      return answer;
    }
    return listAnswer();
  });
});
afterEach(() => cleanup());

const draw = async () => {
  render(<TrackingScreen />);
  await screen.findByLabelText('جهة الشحن');
};
const deskBoxes = () => Array.from(document.querySelectorAll('tbody input[type="checkbox"]')) as HTMLInputElement[];
const cardBoxes = () => Array.from(document.querySelectorAll('ul.md\\:hidden input[type="checkbox"]')) as HTMLInputElement[];
const selectAll = () => screen.getByRole('button', { name: /حدّد كل اللي الشركة بتقول عنهم «تم التوصيل» بهالصفحة/ });
const press = () => screen.getByRole('button', { name: /استلم المحدد/ }) as HTMLButtonElement;

/** The page of the story: two delivered words, and every kind of row that must NOT carry a box. */
const A = 'a1';
const B = 'b2';
const aMixedPage = () => [
  said(A),
  said(B, { shippingStatus: 'OUT_FOR_DELIVERY' }),
  parcel('c3', { courierSaid: word('PARTIALLY_DELIVERED', 'تم توصيلها بشكل جزئي') }),
  parcel('d4', { courierSaid: word('FAILED_DELIVERY', 'مؤجلة') }),
  parcel('e5', { courierSaid: word('RETURNED', 'تم ارجاعها') }),
  parcel('f6'),
  said('g7', { shippingStatus: 'FAILED_DELIVERY' }),
  // «بانتظار الاستلام» with the courier SILENT: no box (with the word «تم التوصيل» it has one — see the test below).
  parcel('h8', { shippingStatus: 'READY_FOR_PICKUP' }),
];


const NAMES = { receive: 'استلم', refuse: /رفض \/ ملغى/, part: 'استلم جزءاً', transfer: 'تحويل', note: 'ملاحظة' };
const present = (root: HTMLElement) => ({
  receive: within(root).queryAllByRole('button', { name: NAMES.receive }).length,
  refuse: within(root).queryAllByRole('button', { name: NAMES.refuse }).length,
  part: within(root).queryAllByRole('button', { name: NAMES.part }).length,
  transfer: within(root).queryAllByRole('button', { name: NAMES.transfer }).length,
  note: within(root).queryAllByRole('button', { name: NAMES.note }).length,
});
const rowOf = (n: string) => within(document.querySelector('table') as HTMLElement).getAllByText(`ORD-${n}`)[0].closest('tr') as HTMLElement;

describe('the same buttons on the same conditions — desk and phone', () => {
  it.each([false, true])('phone=%s: the outcome buttons follow the box, «تحويل» follows its key, the note is always there', async (onPhone) => {
    phone.value = onPhone;
    acts = { deliver: true, transfer: true, writeOff: true };
    rows = [
      parcel('s1'), // SHIPPED: has the box
      parcel('r2', { shippingStatus: 'READY_FOR_PICKUP' }), // no box, company silent
      said('r3', { shippingStatus: 'READY_FOR_PICKUP' }), // box through the company's word
      parcel('d4', { shippingStatus: 'DELIVERED', late: false }), // no box
    ];
    await draw();
    expect(present(rowOf('s1'))).toEqual({ receive: 1, refuse: 1, part: 1, transfer: 1, note: 1 });
    expect(present(rowOf('r2'))).toEqual({ receive: 0, refuse: 0, part: 0, transfer: 1, note: 1 });
    expect(present(rowOf('r3'))).toEqual({ receive: 1, refuse: 1, part: 1, transfer: 1, note: 1 });
    expect(present(rowOf('d4'))).toEqual({ receive: 0, refuse: 0, part: 0, transfer: 1, note: 1 });
  });

  it('without the keys the buttons stay gone — the note stays', async () => {
    acts = { deliver: false, transfer: false, writeOff: false };
    rows = [parcel('s1')];
    await draw();
    expect(present(rowOf('s1'))).toEqual({ receive: 0, refuse: 0, part: 0, transfer: 0, note: 1 });
  });
});

describe('the shape', () => {
  it('«استلم» and «رفض / ملغى» are two siblings on ONE non-wrapping line, and the three quiet ones are inside the «⋯» list', async () => {
    rows = [parcel('s1')];
    await draw();
    const row = rowOf('s1');
    const receive = within(row).getByRole('button', { name: NAMES.receive });
    const refuse = within(row).getByRole('button', { name: NAMES.refuse });
    expect(receive.parentElement).toBe(refuse.parentElement);
    const line = receive.parentElement as HTMLElement;
    expect(line.className).toContain('flex-nowrap');
    expect(refuse.className).toContain('whitespace-nowrap');
    const menu = within(row).getByRole('menu', { hidden: true });
    expect(line.contains(menu)).toBe(true);
    for (const n of [NAMES.part, NAMES.transfer, NAMES.note]) expect(menu.contains(within(row).getByRole('button', { name: n }))).toBe(true);
    expect(menu.contains(receive)).toBe(false);
    expect(menu.contains(refuse)).toBe(false);
  });

  it('«⋯» opens and closes the list, and a choice from it still reaches its handler', async () => {
    rows = [parcel('s1')];
    await draw();
    const row = rowOf('s1');
    const more = within(row).getByRole('button', { name: 'المزيد' });
    const menu = within(row).getByRole('menu', { hidden: true });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(menu.className).toContain('hidden');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(menu.className).not.toContain('hidden');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    fireEvent.click(within(row).getByRole('button', { name: NAMES.transfer }));
    expect(more.getAttribute('aria-expanded')).toBe('false');
  });
});
