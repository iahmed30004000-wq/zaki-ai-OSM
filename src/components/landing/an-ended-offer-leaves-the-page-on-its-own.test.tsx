// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

/**
 * AN OFFER THAT HAS ENDED IS NOT OFFERED, AND THE ORDER NEVER NAMES IT (F44-1 / A-106).
 *
 * The cached landing page is built before an offer's `endsAt` passes and served after it. The order door refuses the
 * ended offer («يرجى اختيار أحد العروض»), but the page used to keep offering it — and kept it SELECTED when it was the
 * default. The form and the offers block now hide an ended offer by `endsAt`, and the order carries a running one.
 */

vi.mock('@/lib/leave-for', () => ({ leaveFor: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: vi.fn(), apiFetch: vi.fn() }));
vi.mock('@/components/tracking/GlobalTrackingProvider', () => ({
  useTracking: () => ({ trackEvent: vi.fn(), registerPixels: vi.fn(), setPageContext: vi.fn() }),
}));

import OrderForm from '@/components/landing/OrderForm';
import { OfferCards } from '@/components/landing/blocks/OfferCards';

const ended = { id: 'ended', name: 'عرض منتهي', quantity: 3, freeQuantity: 0, price: 30, isDefault: true, endsAt: new Date(Date.now() - 3_600_000) };
const running = { id: 'running', name: 'عرض شغّال', quantity: 2, freeQuantity: 0, price: 22, isDefault: false, endsAt: new Date(Date.now() + 3_600_000) };
let sent: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  sent = [];
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.body) sent.push(JSON.parse(String(init.body)));
      return new Response(
        JSON.stringify({ success: true, orderNumber: 'JO1-2026-0700', total: 22, currency: 'JOD', addonToken: 'x'.repeat(40), postOrderOffer: null, postOrderWindowMinutes: 0, recommendations: [] }),
        { status: 200 }
      );
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the order form', () => {
  it('does not offer an ended offer, and the order carries the running one even when the ended one was the default', async () => {
    render(<OrderForm slug="front" productName="كريم" basePrice={12} currency="JOD" offers={[ended, running]} recommendations={[]} regions={['عمّان']} />);
    expect(screen.queryByText(/عرض منتهي/)).toBeNull();
    expect(screen.getAllByText(/عرض شغّال/).length).toBeGreaterThan(0);

    const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;
    fireEvent.change(field('full_name'), { target: { value: 'زبون تجريبي' } });
    fireEvent.change(field('phone'), { target: { value: '0790000001' } });
    fireEvent.change(field('address'), { target: { value: 'شارع تجريبي 5' } });
    fireEvent.click(screen.getByRole('button', { name: /المدينة|المحافظة/ }));
    fireEvent.click(screen.getByRole('button', { name: 'عمّان' }));
    fireEvent.submit(document.querySelector('form')!);
    await screen.findByText(/JO1-2026-0700/);
    expect(sent[0]?.offerId).toBe('running');
  });

  it('a page with no timed offer is exactly as before', () => {
    const plain = [{ ...ended, endsAt: null }, { ...running, endsAt: null }];
    render(<OrderForm slug="front" productName="كريم" basePrice={12} currency="JOD" offers={plain} recommendations={[]} regions={['عمّان']} />);
    expect(screen.getAllByText(/عرض منتهي/).length).toBeGreaterThan(0);
  });
});

describe('a custom page that named an offer through the bridge', () => {
  it('keeps the visitor’s own pick while an offer has ended (the pick is not reverted on every render)', async () => {
    const second = { id: 'second', name: 'عرض ثاني', quantity: 4, freeQuantity: 0, price: 40, isDefault: false, endsAt: null };
    render(<OrderForm slug="front" productName="كريم" basePrice={12} currency="JOD" offers={[ended, running, second]} externalSelectedOfferId="running" recommendations={[]} regions={['عمّان']} />);
    fireEvent.click(screen.getAllByText(/عرض ثاني/)[0]);

    const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;
    fireEvent.change(field('full_name'), { target: { value: 'زبون تجريبي' } });
    fireEvent.change(field('phone'), { target: { value: '0790000001' } });
    fireEvent.change(field('address'), { target: { value: 'شارع تجريبي 5' } });
    fireEvent.click(screen.getByRole('button', { name: /المدينة|المحافظة/ }));
    fireEvent.click(screen.getByRole('button', { name: 'عمّان' }));
    fireEvent.submit(document.querySelector('form')!);
    await screen.findByText(/JO1-2026-0700/);
    expect(sent[0]?.offerId).toBe('second');
  });
});

describe('the offers block', () => {
  it('draws nothing when every offer has ended', () => {
    const { container } = render(<OfferCards offers={[ended]} currency="JOD" />);
    expect(container.querySelector('.lp-offers')).toBeNull();
  });

  it('draws only the offers still running', () => {
    render(<OfferCards offers={[ended, running]} currency="JOD" />);
    expect(screen.queryByText(/عرض منتهي/)).toBeNull();
    expect(screen.getByText(/عرض شغّال/)).toBeTruthy();
  });
});
