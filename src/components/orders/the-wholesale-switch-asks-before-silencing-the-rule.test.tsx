// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * P6b — «زبون جملة» on the customer's card. Drawn only for whoever holds `confirmation.rules_edit`; reads the state once; turning it ON asks first (a «لا» sends nothing);
 * turning it off is plain; the switch shows what the server answered; a refused request leaves it where it was.
 */
const h = vi.hoisted(() => ({
  user: { role: 'USER', permissions: ['confirmation.rules_edit'] } as { role: string; permissions: string[] } | null,
  calls: [] as { url: string; method: string; body?: unknown }[],
  exempt: false,
  sure: true,
  fail: false,
}));
vi.mock('@/context/AppContext', () => ({ useAppOptional: () => (h.user ? { currentUser: h.user } : null) }));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => async () => h.sure }));
vi.mock('@/lib/api-client', () => ({
  apiJson: async (url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? 'GET';
    h.calls.push({ url, method, body: init?.body ? JSON.parse(init.body) : undefined });
    if (method === 'PUT') {
      if (h.fail) throw new Error('refused');
      h.exempt = JSON.parse(init!.body!).exempt;
    }
    return { exempt: h.exempt };
  },
}));

import { WholesaleSwitch } from './WholesaleSwitch';

beforeEach(() => {
  h.user = { role: 'USER', permissions: ['confirmation.rules_edit'] };
  h.calls.length = 0; h.exempt = false; h.sure = true; h.fail = false;
});
afterEach(cleanup);

describe('who sees it', () => {
  it('NEGATIVE: without the key nothing is drawn and nothing is asked', async () => {
    h.user = { role: 'USER', permissions: ['orders.view'] };
    const { container } = render(<WholesaleSwitch customerId="cu1" />);
    expect(container.innerHTML).toBe('');
    expect(h.calls).toEqual([]);
  });

  it('with the key it reads the state once and draws the switch', async () => {
    render(<WholesaleSwitch customerId="cu1" />);
    const sw = await screen.findByRole('switch');
    expect((sw as HTMLInputElement).checked).toBe(false);
    expect(h.calls).toEqual([{ url: '/api/customers/cu1/duplicates-exempt', method: 'GET', body: undefined }]);
  });
});

describe('the press', () => {
  it('ON asks first; a «لا» sends nothing', async () => {
    h.sure = false;
    render(<WholesaleSwitch customerId="cu1" />);
    fireEvent.click(await screen.findByRole('switch'));
    await new Promise((r) => setTimeout(r, 20));
    expect(h.calls.filter((c) => c.method === 'PUT')).toEqual([]);
  });

  it('ON after a yes: one PUT {exempt:true}, and the switch shows what the server said', async () => {
    render(<WholesaleSwitch customerId="cu1" />);
    fireEvent.click(await screen.findByRole('switch'));
    await waitFor(() => expect((screen.getByRole('switch') as HTMLInputElement).checked).toBe(true));
    expect(h.calls.filter((c) => c.method === 'PUT')).toEqual([{ url: '/api/customers/cu1/duplicates-exempt', method: 'PUT', body: { exempt: true } }]);
  });

  it('OFF is plain: no question, one PUT {exempt:false}', async () => {
    h.exempt = true; h.sure = false;
    render(<WholesaleSwitch customerId="cu1" />);
    const sw = await screen.findByRole('switch');
    expect((sw as HTMLInputElement).checked).toBe(true);
    fireEvent.click(sw);
    await waitFor(() => expect((screen.getByRole('switch') as HTMLInputElement).checked).toBe(false));
    expect(h.calls.filter((c) => c.method === 'PUT')).toEqual([{ url: '/api/customers/cu1/duplicates-exempt', method: 'PUT', body: { exempt: false } }]);
  });

  it('NEGATIVE: a refused request leaves the switch where it was', async () => {
    h.fail = true;
    render(<WholesaleSwitch customerId="cu1" />);
    fireEvent.click(await screen.findByRole('switch'));
    await waitFor(() => expect(h.calls.some((c) => c.method === 'PUT')).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    expect((screen.getByRole('switch') as HTMLInputElement).checked).toBe(false);
  });
});
