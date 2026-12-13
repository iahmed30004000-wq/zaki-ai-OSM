// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — THE SCREEN OF «سجّل القطع واعتمد رقم الشركة» (the owner, 13/12, matching fix 3 of four)
 *
 *  What must work: on a card whose answer «اعتُمد رقم الشركة» is refused because the company calls the line «partial» (`WHY.partialFirst`),
 *  a second button opens the EXISTING form (`DeliverDialog`) in its accepting mode: a number per line (defaulting to what was shipped, a
 *  gift line included), THEIR figure beside OURS for those pieces (the server's own `net`, never worked out here), a reason that must be
 *  written, and one press that sends the pieces AND `acceptCourierFigure` in one request. Without that refusal the button is not drawn.
 *  Tests: this file + `src/lib/the-company-partial-is-accepted-with-the-pieces.test.ts` (the doors). Edge cases: no reason (button off) ·
 *  a gift line · the answer came back «matched by itself». Blockers: none new — display + one request; the door is the other file's.
 * ═══════════════════════════════════════════════════════════════════════════
 */
const calls = vi.hoisted(() => ({ list: [] as { url: string; body: Record<string, any> | null }[], accepted: 'ACCEPTED' as string }));
vi.mock('@/lib/api-client', () => ({
  apiJson: async (url: string, init?: { body?: string }) => {
    const body = init?.body ? (JSON.parse(init.body) as Record<string, any>) : null;
    calls.list.push({ url, body });
    if (url.startsWith('/api/orders/')) {
      return { order: { items: [{ id: 'i1', productName: 'هودي', quantity: 2, freeQuantity: 1, unitPrice: 10, discountShare: 0 }] } };
    }
    if (body?.preview) return { preview: { goods: 20, fee: 2, collected: 22, net: 20, anythingTaken: true } };
    return { message: 'تسليم جزئي — تم', accepted: { kind: calls.accepted } };
  },
}));
const toast = vi.hoisted(() => ({ done: vi.fn(), failed: vi.fn(), warn: vi.fn() }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }));

import { PartialDeliveryButton } from './PartialDeliveryButton';

afterEach(() => {
  cleanup();
  calls.list = [];
  calls.accepted = 'ACCEPTED';
  vi.clearAllMocks();
});

const mount = (acceptCourier?: { figure: number }, onDone = vi.fn()) =>
  render(<PartialDeliveryButton statementId="st-1" order={{ id: 'o-1', orderNumber: 'ORD-1', merchantRef: 'MR-1' }} currency="USD" acceptCourier={acceptCourier} onDone={onDone} />);

describe('the second button', () => {
  it('is drawn only when the company\'s «partial» is what refuses the answer', () => {
    mount(undefined);
    expect(screen.queryByText('سجّل القطع واعتمد رقم الشركة')).toBeNull();
    expect(screen.getByText('تسليم جزئي')).toBeTruthy();
    cleanup();
    mount({ figure: 16 });
    expect(screen.getByText('سجّل القطع واعتمد رقم الشركة')).toBeTruthy();
    expect(screen.getByText('تسليم جزئي')).toBeTruthy();
  });
});

describe('the form in its accepting mode', () => {
  const open = async (done = vi.fn()) => {
    mount({ figure: 16 }, done);
    fireEvent.click(screen.getAllByText('سجّل القطع واعتمد رقم الشركة')[0]);
    // one line of 3 pieces (2 + 1 gift), pre-filled at what was shipped
    await waitFor(() => expect(screen.getByDisplayValue('3')).toBeTruthy());
    await waitFor(() => expect(document.querySelector('[data-side-by-side]')?.textContent).toContain('20'));
  };
  const submit = () => screen.getAllByRole('button').find((b) => (b as HTMLButtonElement).type === 'submit' && !!b.textContent)! as HTMLButtonElement;

  it('shows THEIR figure beside OURS for the pieces (the server\'s net) and asks for the reason', async () => {
    await open();
    const block = document.querySelector('[data-side-by-side]')!;
    expect(block.textContent).toContain('رقم الشركة');
    expect(block.textContent).toContain('16');
    expect(block.textContent).toContain('طلبنا حسب القطع');
    // the preview asked the SERVER for it
    expect(calls.list.some((c) => c.body?.preview)).toBe(true);
    expect(screen.getByText('سبب اعتماد رقم الشركة (مطلوب)')).toBeTruthy();
  });

  it('the press is off until a real reason is written, then sends the pieces AND the answer in ONE request', async () => {
    const done = vi.fn();
    await open(done);
    expect(submit().disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/مثال/), { target: { value: 'الشركة سلّمت قطعتين من ثلاثة' } });
    await waitFor(() => expect(submit().disabled).toBe(false));
    fireEvent.click(submit());
    await waitFor(() => expect(done).toHaveBeenCalled());
    const press = calls.list.find((c) => c.url === '/api/ops/tracking/deliver' && !c.body?.preview)!;
    expect(press.body).toMatchObject({
      orderId: 'o-1',
      lines: [{ itemId: 'i1', deliveredQty: 3 }],
      viaStatement: { statementId: 'st-1', acceptCourierFigure: { note: 'الشركة سلّمت قطعتين من ثلاثة' } },
    });
    // the reason is the answer's, not a second order note
    expect(press.body).not.toHaveProperty('note');
    expect(toast.done).toHaveBeenCalledWith(expect.stringContaining('واعتُمد رقم الشركة'));
  });

  it('a press the door answers «matched by itself» says there was nothing to answer', async () => {
    calls.accepted = 'MATCHED_BY_ITSELF';
    await open();
    fireEvent.change(screen.getByPlaceholderText(/مثال/), { target: { value: 'تطابق بعد القطع' } });
    await waitFor(() => expect(submit().disabled).toBe(false));
    fireEvent.click(submit());
    await waitFor(() => expect(toast.done).toHaveBeenCalledWith(expect.stringContaining('تطابقوا')));
  });

  it('the plain «تسليم جزئي» keeps today\'s form: no side-by-side, no reason box, no answer in the request', async () => {
    mount({ figure: 16 });
    fireEvent.click(screen.getAllByText('تسليم جزئي')[0]);
    await waitFor(() => expect(screen.getByDisplayValue('3')).toBeTruthy());
    expect(document.querySelector('[data-side-by-side]')).toBeNull();
    fireEvent.click(submit());
    await waitFor(() => expect(calls.list.some((c) => c.url === '/api/ops/tracking/deliver' && !c.body?.preview)).toBe(true));
    const press = calls.list.find((c) => c.url === '/api/ops/tracking/deliver' && !c.body?.preview)!;
    expect(press.body?.viaStatement).toEqual({ statementId: 'st-1' });
  });
});

describe('the card offers it only for the refusal it answers', () => {
  const src = readFileSync(join(process.cwd(), 'src/components/screens/finance/MatchingScreen.tsx'), 'utf8');
  it('passes the company\'s line when ACCEPTED_COURIER is refused with WHY.partialFirst', () => {
    expect(src).toContain('acceptable && m.decisions?.ACCEPTED_COURIER?.why === PARTIAL_FIRST_WHY');
    expect(src).toContain('acceptCourier={');
  });
});
