// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { CONTACT_FIRST_MESSAGE } from '@/lib/confirmation-queue';
import { CALL_REQUIRED_MESSAGE } from '@/lib/call-gate-words';
import { outcomeLocks } from './shughli/outcome-locks';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE CARD SAYS «سجّلي المكالمة أول» — AND GIVES THE BUTTONS THAT OPEN IT (the owner's «call logging» decision, C1, 2026-12-08).
 *
 * DEFINITION OF DONE for this file:
 *   · `callLogged: false` ⇒ «تأكيد الطلب» is shut with the door's own sentence, and the panel under it carries «العميل أجاب» and «تواصلت عالواتساب» — no dead end;
 *   · each of the two buttons reaches `onLogCall` with the order and its method (PHONE / WHATSAPP); nothing else is pressed;
 *   · NEGATIVE: `callLogged: true` and an answer with no `callLogged` shut nothing and draw no panel (the rule off, a bypass, an older answer — the door decides);
 *   · «شغلي»: the same lock on the yes and on the reasons that need a word, and none when the answer did not say;
 *   · without `orders.contact_log` the panel says so instead of drawing buttons that would be refused.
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
  regionId: 'r-1',
  region: { name: 'المحافظة الأولى' },
  moderatorId: 'm-1',
  moderator: { id: 'm-1', name: 'مدخلة' },
  createdBy: null,
  channel: null,
  customer: { id: 'c-1', fullName: 'زبون تجريبي', rawPhone: '0790000000', city: 'مدينة', address: 'شارع' },
  items: [{ id: 'i-1', productName: 'منتج', quantity: 1, freeQuantity: 0 }],
  // One press on «اتصل» is on the order (OPENED): the older rule is met, the new one is not.
  _count: { contactAttempts: 1 },
};

const fn = () => vi.fn<(...a: unknown[]) => void>();
function draw(over: Partial<CardOrder> = {}, props: Record<string, unknown> = {}) {
  const on = { onOpenOrder: fn(), onNoAnswer: fn(), onUnreachable: fn(), onConfirm: fn(), onDialog: fn(), onContacted: fn(), onLogCall: fn() };
  const order = { ...ORDER, ...over };
  render(
    <OrderCard
      order={order}
      domId="d"
      flash={false}
      data={{ noAnswerLimit: 3, serverNow: '2026-12-08T09:00:00.000Z', dialCode: '962' }}
      readOnly={false}
      watchedName=""
      phone={false}
      busy={false}
      canLogContact
      canRaiseIssue
      canAskAssistant
      proofOn={false}
      lock={{ text: null }}
      contactFirstText={CONTACT_FIRST_MESSAGE}
      holderId="u-1"
      presses={on}
      {...props}
    />
  );
  return { on, order };
}

describe('the desk card', () => {
  it('callLogged:false shuts the yes with the door’s sentence and draws the two log buttons under it', () => {
    const { on, order } = draw({ callLogged: false });
    const yes = screen.getByRole('button', { name: /تأكيد الطلب/ });
    expect(yes.hasAttribute('disabled') || yes.getAttribute('aria-disabled') === 'true').toBe(true);
    expect(document.querySelector('[data-call-required]')?.textContent).toContain(CALL_REQUIRED_MESSAGE);

    fireEvent.click(screen.getByRole('button', { name: 'العميل أجاب' }));
    expect(on.onLogCall).toHaveBeenLastCalledWith(order, 'PHONE');
    fireEvent.click(screen.getByRole('button', { name: 'تواصلت عالواتساب' }));
    expect(on.onLogCall).toHaveBeenLastCalledWith(order, 'WHATSAPP');
    expect(on.onLogCall).toHaveBeenCalledTimes(2);
    expect(on.onConfirm).not.toHaveBeenCalled();
  });

  it.each([
    ['the order is logged', { callLogged: true }],
    ['the answer did not say (the rule off, a bypass key, an older server)', {}],
  ])('NEGATIVE: %s ⇒ no panel, and the yes is as it was', (_name, over) => {
    const { on, order } = draw(over);
    expect(document.querySelector('[data-call-required]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الطلب/ }));
    expect(on.onConfirm).toHaveBeenCalledWith(order);
  });

  it('without `orders.contact_log` the panel says so and draws no button that would be refused', () => {
    draw({ callLogged: false }, { canLogContact: false });
    expect(document.querySelector('[data-call-required]')?.textContent).toContain('صلاحية');
    expect(screen.queryByRole('button', { name: 'تواصلت عالواتساب' })).toBeNull();
  });
});

describe('«شغلي» locks', () => {
  const ask = (callLogged?: boolean, attempts = 1) =>
    outcomeLocks({ attempts, regionId: 'r-1', proof: { text: null, wait: false }, contactFirstText: CONTACT_FIRST_MESSAGE, callLogged });

  it('callLogged:false shuts the yes with the door’s sentence and the reasons that need a word — not the ones that need none', () => {
    const l = ask(false);
    expect(l.confirm).toBe(CALL_REQUIRED_MESSAGE);
    expect(l.callRequired).toBe(true);
    expect(l.rejectReason('CUSTOMER_CHANGED_MIND')).toBe(true);
    expect(l.rejectReason('DUPLICATE_ORDER')).toBe(false);
  });

  it('logged, or not said: nothing shut by this rule', () => {
    for (const l of [ask(true), ask(undefined)]) {
      expect(l.confirm).toBeNull();
      expect(l.callRequired).toBe(false);
      expect(l.rejectReason('CUSTOMER_CHANGED_MIND')).toBe(false);
    }
  });

  it('with no press at all, the older «اتصل أول» keeps its place before this one', () => {
    expect(ask(false, 0).confirm).toBe(CONTACT_FIRST_MESSAGE);
  });
});
