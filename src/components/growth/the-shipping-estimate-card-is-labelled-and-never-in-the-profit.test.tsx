// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * «كلفة شحن مقدّرة» (26/12): drawn from the two numbers the owner saved (never a default), labelled an estimate that is NOT taken from the profit,
 * edited only with the fee table's key, and drawn as nothing when the door gives no answer.
 */
const { api, toast } = vi.hoisted(() => ({ api: vi.fn(), toast: { done: vi.fn(), failed: vi.fn() } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }));
vi.mock('@/components/ui/Money', () => ({ Money: ({ value }: { value: number }) => <span>{`M${value}`}</span> }));

import { ShippingEstimateCard } from './ShippingEstimateCard';

const saved = { estimate: { perDelivered: 3.81, perReturned: 0.13, updatedAt: '2026-12-26T10:00:00Z' }, max: 10000 };
const none = { estimate: null, max: 10000 };

beforeEach(() => { vi.clearAllMocks(); api.mockResolvedValue(saved); });
afterEach(cleanup);

describe('the card', () => {
  it('shows delivered × a + returned × b for the board’s period, and says it is an estimate that is not in the profit', async () => {
    render(<ShippingEstimateCard delivered={100} returned={40} mayEdit={false} />);
    await screen.findByText('M386.2');
    expect(screen.getByText(/تقدير — مش مطروحة من الربح المعروض/)).toBeTruthy();
    expect(screen.getByText(/100 مسلَّم × 3.81 \+ 40 مرتجع × 0.13/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull(); // no key, no buttons
  });

  it('with nothing saved there is NO figure — the invitation, and the inputs only for the key that edits', async () => {
    api.mockResolvedValue(none);
    render(<ShippingEstimateCard delivered={100} returned={40} mayEdit />);
    await screen.findByText(/كلفة الشحن بالربح المعروض صفر/);
    expect(screen.queryByText(/^M/)).toBeNull();
    expect(screen.getByLabelText('كلفة الطرد المسلَّم')).toBeTruthy();
    cleanup();
    render(<ShippingEstimateCard delivered={100} returned={40} mayEdit={false} />);
    api.mockResolvedValue(none);
    await waitFor(() => expect(api).toHaveBeenCalled());
  });

  it('saves HER two numbers, then draws the estimate from the answer', async () => {
    api.mockResolvedValueOnce(none);
    render(<ShippingEstimateCard delivered={10} returned={4} mayEdit />);
    await screen.findByLabelText('كلفة الطرد المسلَّم');
    expect((screen.getByRole('button', { name: 'احفظ التقدير' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('كلفة الطرد المسلَّم'), { target: { value: '3.81' } });
    fireEvent.change(screen.getByLabelText('كلفة الطرد المرتجع'), { target: { value: '0.13' } });
    api.mockClear();
    api.mockResolvedValue(saved);
    fireEvent.click(screen.getByRole('button', { name: 'احفظ التقدير' }));
    await screen.findByText('M38.62');
    const [url, init] = api.mock.calls[0] as [string, { method: string; body: string }];
    expect(url).toBe('/api/settings/shipping-estimate');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ perDelivered: 3.81, perReturned: 0.13 });
  });

  it('«امسح التقدير» sends clear, and the figure goes', async () => {
    render(<ShippingEstimateCard delivered={10} returned={4} mayEdit />);
    await screen.findByText('M38.62');
    api.mockClear();
    api.mockResolvedValue(none);
    fireEvent.click(screen.getByRole('button', { name: 'امسح التقدير' }));
    await screen.findByText(/كلفة الشحن بالربح المعروض صفر/);
    expect(JSON.parse((api.mock.calls[0][1] as { body: string }).body)).toEqual({ clear: true });
  });

  it('NEGATIVE: an answer of another shape, or no answer, draws nothing', async () => {
    api.mockResolvedValue({ campaigns: [] });
    const { container } = render(<ShippingEstimateCard delivered={1} returned={1} mayEdit />);
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(container.textContent).toBe('');
    cleanup();
    api.mockRejectedValue(new Error('x'));
    const again = render(<ShippingEstimateCard delivered={1} returned={1} mayEdit />);
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    expect(again.container.textContent).toBe('');
  });
});
