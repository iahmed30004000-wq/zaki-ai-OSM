// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ORDER WINDOW’S «تأكيد الطلب» SAYS THE PIECES FIRST (7/12).
 *
 * DEFINITION OF DONE: an order that carries `variantRequired` (the server’s sentence: a piece has no colour/size chosen)
 * ⇒ the confirm form shows that very sentence and its «تأكيد» is shut, nothing is sent; an order that does not carry
 * it (a product without variants, or every piece chosen) ⇒ no sentence, the button is open and the two requests go out.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));

import { ConfirmationActions } from './ConfirmationActions';

const base = { id: 'o-1', orderNumber: 'ORD-1', confirmationStatus: 'IN_PROGRESS', version: 1, regionId: 'r-dam' };
const SENTENCE = 'حددي اللون للقطعة 3';
const reply = (body: unknown, ok = true) => ({ ok, json: async () => body });

beforeEach(() => {
  vi.clearAllMocks();
  apiFetch.mockImplementation(async (url: string, init?: { method?: string }) =>
    init?.method === 'POST' ? reply({}) : reply({ attempts: [], summary: null })
  );
});
afterEach(cleanup);

const open = async (order: Record<string, unknown>) => {
  render(<ConfirmationActions order={order} ar isRtl onRefreshOrder={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: 'تأكيد الطلب' }));
  await screen.findByText(/سيتم تسجيل تأكيد العميل للطلب/);
};
const send = () => screen.getByRole('button', { name: 'تأكيد' }) as HTMLButtonElement;
const posts = () => apiFetch.mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === 'POST');

describe('an order with a piece that has no colour chosen', () => {
  it('shows the server’s sentence and shuts «تأكيد» — nothing is sent', async () => {
    await open({ ...base, variantRequired: SENTENCE });
    expect(screen.getByTestId('variant-required').textContent).toBe(SENTENCE);
    expect(send().disabled).toBe(true);
    fireEvent.click(send());
    expect(posts()).toEqual([]);
  });

  it('the other forms are not held back: «تأجيل» still asks only for its date', async () => {
    render(<ConfirmationActions order={{ ...base, variantRequired: SENTENCE }} ar isRtl onRefreshOrder={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'تأجيل' }));
    await screen.findByText(/تحديد موعد المتابعة إلزامي/);
    expect(screen.queryByTestId('variant-required')).toBeNull();
  });
});

describe('NEGATIVE: an order with nothing owed', () => {
  it('shows no sentence, the button is open, and the attempt and the confirmation both go out', async () => {
    await open({ ...base });
    expect(screen.queryByTestId('variant-required')).toBeNull();
    expect(send().disabled).toBe(false);
    fireEvent.click(send());
    await vi.waitFor(() => expect(posts().map((c) => String(c[0]))).toEqual(['/api/orders/o-1/contact-attempts', '/api/orders/o-1/confirmation']));
  });

  it('a null or empty `variantRequired` is nothing owed', async () => {
    await open({ ...base, variantRequired: null });
    expect(screen.queryByTestId('variant-required')).toBeNull();
    expect(send().disabled).toBe(false);
  });
});
