// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * «تأكيد» AND «إلغاء نهائي» ON HER WIN-BACK LIST CARRY THE ORDER'S VERSION (Salwa, 29/11).
 *
 * The confirmation door refuses any decision without `expectedVersion` («يلزم تمرير رقم النسخة…»). The list sent none, so
 * every «إلغاء نهائي» closed the customer for good and then stopped at the door, the order left as it was. The list now hands
 * out each order's version and both presses send it back.
 */
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ failed: vi.fn(), done: vi.fn(), warn: vi.fn() }) }));
vi.mock('@/components/orders/OrderRef', () => ({ OrderRef: ({ number }: { number: string }) => <span>{number}</span> }));
vi.mock('@/hooks/useLiveRefresh', () => ({ useLiveRefresh: (fn: () => void) => React.useEffect(() => void fn(), [fn]) }));
vi.mock('@/components/screens/confirmation/ActionDialogs', () => ({
  RejectDialog: ({ onSubmit }: { onSubmit: (v: { rejectionReason: string; note: string }) => void }) => (
    <button onClick={() => onSubmit({ rejectionReason: 'NOT_INTERESTED', note: 'ما بدو' })}>ثبّت الإلغاء</button>
  ),
}));

import { WinbackListScreen } from './WinbackListScreen';

const ROWS = {
  rows: [
    {
      id: 'w1', orderNumber: 'WB-1', product: 'كريم', pieces: 3, total: 20, currency: 'USD', touched: true, oldOrderNumber: 'ORD-9',
      oldPieces: 6, options: { one: 12, three: 20 }, leavesAt: null, version: 7, phone: '0952554562', attempts: 1,
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  api.mockImplementation(async (url: string) => (url === '/api/confirmation/winback/list' ? ROWS : { ok: true }));
});
afterEach(cleanup);

const doorCall = () => api.mock.calls.find((c) => c[0] === '/api/orders/w1/confirmation');

describe('her decisions reach the confirmation door with the version she loaded', () => {
  it('«تأكيد» sends expectedVersion', async () => {
    render(<WinbackListScreen />);
    await screen.findAllByText('WB-1');
    fireEvent.click(screen.getAllByRole('button', { name: 'تأكيد' })[0]);
    await waitFor(() => expect(doorCall()).toBeTruthy());
    expect(JSON.parse(doorCall()![1].body)).toEqual({ action: 'confirm', expectedVersion: 7 });
  });

  it('«إلغاء نهائي» closes the customer, then ends the order with expectedVersion', async () => {
    render(<WinbackListScreen />);
    await screen.findAllByText('WB-1');
    fireEvent.click(screen.getAllByRole('button', { name: 'إلغاء نهائي' })[0]);
    fireEvent.click(await screen.findByText('ثبّت الإلغاء'));
    await waitFor(() => expect(doorCall()).toBeTruthy());
    const urls = api.mock.calls.map((c) => c[0]);
    expect(urls.indexOf('/api/confirmation/winback/list/w1/never')).toBeLessThan(urls.indexOf('/api/orders/w1/confirmation'));
    const body = JSON.parse(doorCall()![1].body);
    expect(body).toMatchObject({ action: 'reject', expectedVersion: 7, rejectionReason: 'NOT_INTERESTED' });
  });
});
