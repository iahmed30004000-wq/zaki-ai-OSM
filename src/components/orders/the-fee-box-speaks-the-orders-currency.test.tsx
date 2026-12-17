// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * F-49 (A-021) — «رسوم التوصيل» IS WRITTEN IN THE ORDER'S OWN CURRENCY, AND ITS BOX STEPS BY THAT CURRENCY'S SMALLEST UNIT.
 *
 * The box said «رسوم التوصيل ($)» in every store, stepped by 0.01 in a three-decimal store, and its help line printed a
 * count taken once («30 من 56 طلباً») for everybody. Display only: what is typed is still sent as typed, nothing stored
 * changes. Harness of `delivery-fee-box-has-three-states.test.tsx`.
 */

import { ShippingSection } from './ShippingSection';
import { moneyStep } from '@/lib/format';

const ORDER = {
  id: 'ord-1', version: 7, shippingStatus: 'READY_FOR_SHIPPING', deliveryProviderId: null, deliveryProvider: null,
  shippingBatch: null, trackingNumber: null, deliveryFee: 2.5, shippedAt: null, outForDeliveryAt: null, deliveredAt: null,
  lockedById: null, lockExpiresAt: null,
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = url.includes('delivery-attempts') ? { attempts: [] } : { providers: [] };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the delivery fee box of the order window', () => {
  it('in a JOD store: says JOD, steps by 0.001, and the help line carries no old count', async () => {
    const user = userEvent.setup();
    render(<ShippingSection order={ORDER} ar isRtl onRefreshOrder={() => {}} currency={{ code: 'JOD', minorUnit: 3 }} />);
    await waitFor(() => expect(screen.getByText('الشحن والتوصيل')).toBeTruthy());
    await user.click(screen.getByRole('button', { name: /رقم التتبع/ }));

    const box = (await screen.findByLabelText('رسوم التوصيل (JOD)')) as HTMLInputElement;
    expect(box.step).toBe('0.001');
    expect(screen.queryByLabelText(/\(\$\)/)).toBeNull();
    expect(document.body.textContent).not.toContain('30 من 56');
    expect(document.body.textContent).toContain('فارغة = لم تُسجَّل بعد.');
  });

  it('with no currency known yet: no code is guessed, and the step stays the 0.01 it was', async () => {
    const user = userEvent.setup();
    render(<ShippingSection order={ORDER} ar isRtl onRefreshOrder={() => {}} />);
    await waitFor(() => expect(screen.getByText('الشحن والتوصيل')).toBeTruthy());
    await user.click(screen.getByRole('button', { name: /رقم التتبع/ }));

    const box = (await screen.findByLabelText('رسوم التوصيل')) as HTMLInputElement;
    expect(box.step).toBe('0.01');
  });
});

describe('moneyStep — the smallest unit as text', () => {
  it('three, two and zero decimals; nothing known is the old 0.01', () => {
    expect(moneyStep({ minorUnit: 3 })).toBe('0.001');
    expect(moneyStep({ minorUnit: 2 })).toBe('0.01');
    expect(moneyStep({ minorUnit: 0 })).toBe('1');
    expect(moneyStep(null)).toBe('0.01');
    expect(moneyStep(undefined)).toBe('0.01');
  });
});
