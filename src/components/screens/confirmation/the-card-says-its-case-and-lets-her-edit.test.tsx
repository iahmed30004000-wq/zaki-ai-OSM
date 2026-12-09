// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { CONTACT_FIRST_MESSAGE } from '@/lib/confirmation-queue';

/**
 * DEFINITION OF DONE — card v2, Part 4 (the card's own half; the server's lines have their own tests).
 *   · every card carries «تعديل الطلب» (outlined) — a new order, a win-back, a callback hold, on a desk and on a phone;
 *   · the case's facts are a box under the lines; a card with none draws no box and no empty line;
 *   · the meta line is «زبون · … · المصدر · العمر» — never the customer's name;
 *   · «الزبون رجع رن»: no اتصال / لا يرد / مغلق buttons, but «تأكيد» and «تعديل الطلب» stay;
 *   · «تعديل الطلب» opens the two fields under the buttons (no window) when the screen hands the editor in, and keeps opening
 *     the order window as before when it does not;
 *   · a field is saved 600 ms after the typing stops, through the screen's one save, saying «✓ انحفظ» or «ما انحفظ — جرّبي كمان مرة».
 */

vi.mock('@/components/orders/ContactButtons', () => ({ ContactButtons: () => <button type="button">اتصل</button> }));
vi.mock('@/components/orders/CustomerHistory', () => ({ CustomerHistoryButton: () => null }));
vi.mock('@/components/orders/CopyValue', () => ({ CopyValue: () => null }));

import { OrderCard, type CardOrder } from './OrderCard';
import { InlineOrderEdit, SAVE_FAILED_WORDS } from './InlineOrderEdit';

afterEach(cleanup);

const ORDER: CardOrder = {
  id: 'o-1',
  orderNumber: 'ORD-26-0001',
  state: 'PENDING_CONFIRMATION',
  previousOrders: 0,
  totalAmount: 25,
  currency: 'JOD',
  claimedAt: '2026-12-09T08:00:00.000Z',
  createdAt: '2026-12-09T07:00:00.000Z',
  firstActionAt: '2026-12-09T08:05:00.000Z',
  postponedUntil: null,
  postponePreferredTime: null,
  postponeCount: 0,
  noAnswerCount: 0,
  source: 'MANUAL',
  regionId: 'r-1',
  region: { name: 'عمّان' },
  moderatorId: 'm-1',
  moderator: { id: 'm-1', name: 'مدخلة' },
  createdBy: null,
  channel: null,
  customer: { id: 'c-1', fullName: 'اسم الزبون السرّي', rawPhone: '0790000000', city: 'عمّان', address: 'شارع' },
  items: [{ id: 'i-1', productName: 'منتج', quantity: 1, freeQuantity: 0 }],
  _count: { contactAttempts: 1 },
};
const DATA = { noAnswerLimit: 3, serverNow: '2026-12-09T09:00:00.000Z', dialCode: '962' };
const noop = () => {};

function draw(over: Partial<CardOrder> = {}, props: Partial<React.ComponentProps<typeof OrderCard<CardOrder>>> = {}) {
  const onOpenOrder = vi.fn();
  render(
    <OrderCard
      order={{ ...ORDER, ...over }}
      domId="d"
      flash={false}
      data={DATA}
      readOnly={false}
      watchedName=""
      phone={false}
      busy={false}
      canLogContact
      canAskAssistant
      proofOn={false}
      lock={{ text: null }}
      contactFirstText={CONTACT_FIRST_MESSAGE}
      holderId="u-1"
      presses={{ onOpenOrder, onNoAnswer: noop, onUnreachable: noop, onConfirm: noop, onDialog: noop, onContacted: noop, onLogCall: noop }}
      {...props}
    />,
  );
  return { onOpenOrder };
}

describe('«تعديل الطلب» is on every card', () => {
  for (const [name, over] of [
    ['a new order', {}],
    ['a no-answer order', { noAnswerCount: 1 }],
    ['a callback hold', { facts: { lines: [{ label: 'مين رجع رن', value: 'اليوم' }], callback: true } }],
  ] as [string, Partial<CardOrder>][]) {
    for (const phone of [false, true]) {
      it(`${name} · ${phone ? 'phone' : 'desk'}`, () => {
        draw(over, { phone });
        expect(screen.getByRole('button', { name: 'تعديل الطلب' })).toBeTruthy();
      });
    }
  }

  it('without the screen’s editor it opens the order window as «افتح وعدّل» always did', () => {
    const { onOpenOrder } = draw();
    fireEvent.click(screen.getByRole('button', { name: 'تعديل الطلب' }));
    expect(onOpenOrder).toHaveBeenCalledTimes(1);
  });

  it('with the editor it opens the fields under the buttons and does not open the window', () => {
    const { onOpenOrder } = draw({}, { editor: <div data-testid="fields" /> });
    expect(screen.queryByTestId('fields')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'تعديل الطلب' }));
    expect(screen.getByTestId('fields')).toBeTruthy();
    expect(onOpenOrder).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'تعديل الطلب' }));
    expect(screen.queryByTestId('fields')).toBeNull();
  });
});

describe('the case box and the meta line', () => {
  it('draws each fact as «label: value», and nothing for a card with no facts', () => {
    draw({ facts: { lines: [{ label: 'آخر مين سحبه', value: 'سلمى — اليوم 10:05 · مشغول' }, { label: 'الموعد', value: 'اليوم 14:00' }] } });
    const box = document.querySelector('[data-card-facts]')!;
    expect(box.textContent).toContain('آخر مين سحبه: سلمى — اليوم 10:05 · مشغول');
    expect(box.textContent).toContain('الموعد: اليوم 14:00');
    cleanup();
    draw();
    expect(document.querySelector('[data-card-facts]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/undefined|null/);
  });

  it('a duplicate line is red and links to the other order', () => {
    draw({ facts: { lines: [{ value: 'في طلب تاني شغّال لنفس الرقم: ORD-26-0002 — جديد', href: '/orders?highlight=o-2', danger: true }] } });
    const line = document.querySelector('[data-fact-line="danger"]')!;
    expect(line.querySelector('a')!.getAttribute('href')).toBe('/orders?highlight=o-2');
  });

  it('the meta line is «زبون · المحافظة · المصدر · العمر» and never the customer’s name', () => {
    draw();
    const meta = document.querySelector('[data-card-meta]')!.textContent!;
    expect(meta.startsWith('زبون · عمّان · ')).toBe(true);
    expect(meta).toContain('قبل 2 س');
    expect(meta).not.toContain('اسم الزبون السرّي');
  });

  it('the last attempt says what happens next', () => {
    draw({ noAnswerCount: 2, facts: { lines: [], lastAttempt: 'آخر محاولة: إذا ما رد بيتسكّر تلقائي حسب القواعد' } });
    expect(document.querySelector('[data-last-attempt]')!.textContent).toContain('آخر محاولة');
  });
});

describe('«الزبون رجع رن» — no calling buttons', () => {
  it('keeps «تأكيد الطلب» and «تعديل الطلب», drops اتصل · لا يرد · مغلق', () => {
    draw({ facts: { lines: [], callback: true } });
    expect(screen.getByRole('button', { name: 'تأكيد الطلب' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'تعديل الطلب' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^لا يرد/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /مغلق أو خارج التغطية/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'اتصل' })).toBeNull();
  });
});

describe('the inline fields', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it('saves a field 600 ms after the typing stops, once, and says so', async () => {
    const save = vi.fn(async () => ({ ok: true as const }));
    render(<InlineOrderEdit altPhone={null} notes={null} save={save} onOpenFull={noop} />);
    type('رقم تاني', '0791234567');
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(save).not.toHaveBeenCalled();
    type('رقم تاني', '07912345678');
    await act(async () => { vi.advanceTimersByTime(700); });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ customerAltPhone: '07912345678' });
    expect(document.body.textContent).toContain('✓ انحفظ');
  });

  it('a failed save is said in words and the field keeps what she typed', async () => {
    const save = vi.fn(async () => ({ ok: false as const }));
    render(<InlineOrderEdit altPhone={null} notes={null} save={save} onOpenFull={noop} />);
    type('ملاحظة للمندوب', 'اتصل قبل ما توصل');
    await act(async () => { vi.advanceTimersByTime(700); });
    expect(document.body.textContent).toContain(SAVE_FAILED_WORDS);
    expect((screen.getByLabelText('ملاحظة للمندوب') as HTMLInputElement).value).toBe('اتصل قبل ما توصل');
  });

  it('an emptied field is saved as null, and an unchanged one is not saved at all', async () => {
    const save = vi.fn(async () => ({ ok: true as const }));
    render(<InlineOrderEdit altPhone="0791111111" notes={null} save={save} onOpenFull={noop} />);
    type('رقم تاني', '0791111111');
    await act(async () => { vi.advanceTimersByTime(700); });
    expect(save).not.toHaveBeenCalled();
    type('رقم تاني', '');
    await act(async () => { vi.advanceTimersByTime(700); });
    expect(save).toHaveBeenCalledWith({ customerAltPhone: null });
  });
});
