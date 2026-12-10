// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { CONTACT_FIRST_MESSAGE } from '@/lib/confirmation-queue';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE CARD SHOWS WHAT THE STORE ASKS BEFORE A YES (card v2, Part 5).
 *
 * DEFINITION OF DONE for this file:
 *   · a store with a list: one chip per listed field — amber button «ناقص: <field>» or green «<field>» (the address chip never prints the address);
 *   · the yes reads «أكّدت — ناقص A وB» and is shut while anything is missing; complete = «أكّدت» and it presses through;
 *   · a missing field opens by itself with the editor the screen drew; a tap on its chip closes it;
 *   · the pieces chip is not drawn for an order with no variant product;
 *   · NEGATIVE: a store with no list (no `required`) draws no chips and the yes keeps «تأكيد الطلب» — byte-for-byte what it was.
 * ═══════════════════════════════════════════════════════════════════════
 */

vi.mock('@/components/orders/ContactButtons', () => ({ ContactButtons: () => null }));
vi.mock('@/components/orders/CustomerHistory', () => ({ CustomerHistoryButton: () => null }));
vi.mock('@/components/orders/CopyValue', () => ({ CopyValue: () => null }));

import { OrderCard, type CardOrder } from './OrderCard';

afterEach(cleanup);

const ORDER: CardOrder = {
  id: 'o-1',
  orderNumber: 'ORD-26-0001',
  state: 'PENDING_CONFIRMATION',
  previousOrders: 0,
  totalAmount: 25,
  currency: 'JOD',
  claimedAt: '2026-12-08T08:00:00.000Z',
  firstActionAt: null,
  postponedUntil: null,
  postponePreferredTime: null,
  postponeCount: 0,
  noAnswerCount: 0,
  source: 'MANUAL',
  regionId: null,
  region: null,
  moderatorId: 'm-1',
  moderator: { id: 'm-1', name: 'مدخلة' },
  createdBy: null,
  channel: null,
  customer: { id: 'c-1', fullName: 'زبون تجريبي', rawPhone: '0790000000', city: 'مدينة', address: '' },
  items: [{ id: 'i-1', productName: 'هودي', quantity: 3, freeQuantity: 0, variantSummary: null }],
  variantRequired: 'حددي اللون للقطعة 1',
  callLogged: true,
  _count: { contactAttempts: 1 },
};

function draw(over: Partial<CardOrder> = {}, editors?: Record<string, React.ReactNode>) {
  const onConfirm = vi.fn();
  render(
    <OrderCard
      order={{ ...ORDER, ...over }}
      domId="d"
      flash={false}
      data={{ noAnswerLimit: 3, serverNow: '2026-12-08T09:00:00.000Z', dialCode: '962' }}
      readOnly={false}
      watchedName=""
      phone
      busy={false}
      canLogContact
      canAskAssistant={false}
      proofOn={false}
      lock={{ text: null }}
      contactFirstText={CONTACT_FIRST_MESSAGE}
      holderId="u-1"
      fieldEditors={editors}
      presses={{ onOpenOrder: vi.fn(), onNoAnswer: vi.fn(), onUnreachable: vi.fn(), onConfirm, onDialog: vi.fn() }}
    />
  );
  return { onConfirm };
}

describe('the chips and the yes of a store that asked for fields', () => {
  it('draws an amber chip per missing field and says them in the yes', () => {
    draw({ required: ['CALL', 'GOVERNORATE', 'ADDRESS', 'PIECES'] });
    const chips = Array.from(document.querySelectorAll('[data-chip]')).map((c) => `${c.getAttribute('data-chip')}:${c.textContent}`);
    expect(chips).toEqual(['done:مكالمة', 'missing:ناقص: المحافظة', 'missing:ناقص: العنوان', 'missing:ناقص: القطع']);
    const yes = screen.getByRole('button', { name: /أكّدت/ });
    expect(yes.textContent).toContain('أكّدت — ناقص المحافظة والعنوان والقطع');
    expect((yes as HTMLButtonElement).disabled).toBe(true);
    expect(yes.className).toContain('border-dashed');
  });

  it('a done chip is green, not a button, and the address chip never prints the address', () => {
    draw({ required: ['GOVERNORATE', 'ADDRESS'], regionId: 'r-1', region: { name: 'عمّان' }, customer: { ...ORDER.customer, address: 'شارع الاختبار 12' } });
    const done = Array.from(document.querySelectorAll('[data-chip="done"]'));
    expect(done.map((c) => c.textContent)).toEqual(['المحافظة: عمّان', 'العنوان']);
    expect(done.every((c) => c.tagName !== 'BUTTON')).toBe(true);
    expect(document.body.textContent).not.toContain('تأكيد الطلب');
    expect(document.querySelector('[data-chip="done"]')!.textContent).not.toContain('شارع الاختبار');
  });

  it('everything present: «أكّدت» solid, and the press goes through', () => {
    const { onConfirm } = draw({
      required: ['CALL', 'GOVERNORATE', 'PIECES'],
      regionId: 'r-1',
      region: { name: 'عمّان' },
      variantRequired: null,
      items: [{ id: 'i-1', productName: 'هودي', quantity: 3, freeQuantity: 0, variantSummary: 'خمري L ×2 · كحلي XL' }],
    });
    const yes = screen.getByRole('button', { name: /أكّدت/ });
    expect(yes.textContent).toBe('أكّدت');
    expect(yes.className).not.toContain('border-dashed');
    expect(document.querySelector('[data-chip="done"]:last-child')!.textContent).toBe('القطع: خمري L ×2 · كحلي XL');
    fireEvent.click(yes);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('a missing field opens by itself with its editor; the chip closes it and opens it again', () => {
    draw({ required: ['ADDRESS'] }, { ADDRESS: <p>محرر العنوان</p> });
    expect(screen.getByText('محرر العنوان')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ناقص: العنوان' }));
    expect(screen.queryByText('محرر العنوان')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ناقص: العنوان' }));
    expect(screen.getByText('محرر العنوان')).toBeTruthy();
  });

  it('no pieces chip for an order with no variant product', () => {
    draw({ required: ['PIECES'], variantRequired: null, items: [{ id: 'i-1', productName: 'منتج', quantity: 1, freeQuantity: 0 }] });
    expect(document.querySelector('[data-chip]')).toBeNull();
  });
});

describe('a store with no list', () => {
  it('draws no chips and keeps «تأكيد الطلب»', () => {
    draw({ regionId: 'r-1', region: { name: 'عمّان' }, variantRequired: null });
    expect(document.querySelector('[data-missing-chips]')).toBeNull();
    expect(screen.getByRole('button', { name: 'تأكيد الطلب' })).toBeTruthy();
    expect(screen.queryByText(/أكّدت/)).toBeNull();
  });
});
