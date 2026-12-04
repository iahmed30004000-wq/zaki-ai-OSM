// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * RET-b: the winback rules screen sets «المرتجع بينزل بعد كم يوم» (`winback.returnsAfterDays`) — off by default (the key is absent), on seeds it with the cancelled kind's days,
 * edits it, turns it off again by dropping the key. The screen types no price: the returned parcel is priced by the same per-offer table below it, and says so.
 */
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));

import { WinbackRulesSection } from './WinbackRulesSection';
import type { CenterWinback } from '@/lib/confirmation-center/settings-model';

const catalogue = { currency: 'JOD', minorUnit: 2, products: [], reasons: [], ranges: { afterDays: { min: 1, max: 90 } }, fromCompany: { afterDays: 14, reasons: [] } };
const base: CenterWinback = { afterDays: 14, reasons: [], discounts: [] };

const mount = (value: CenterWinback) => {
  api.mockResolvedValue(catalogue);
  const onChange = vi.fn();
  render(<WinbackRulesSection value={value} onChange={onChange} canEdit />);
  return onChange;
};

afterEach(cleanup);

describe('the returns’ own days on the winback rules screen', () => {
  it('off by default: no days box; switching it on seeds the cancelled kind’s days', async () => {
    const onChange = mount(base);
    const box = await screen.findByLabelText('المرتجع من شركة الشحن إله مهلة وبوكت لحاله');
    expect(screen.queryByLabelText(/المرتجع بينزل بعد كم يوم/)).toBeNull();
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith({ ...base, returnsAfterDays: 14 });
  });

  it('on: the box shows the days, edits them, and switching off drops the key (never a null)', async () => {
    const onChange = mount({ ...base, returnsAfterDays: 3 });
    const days = await screen.findByLabelText(/المرتجع بينزل بعد كم يوم/);
    expect((days as HTMLInputElement).value).toBe('3');
    fireEvent.change(days, { target: { value: '5' } });
    expect(onChange).toHaveBeenCalledWith({ ...base, returnsAfterDays: 5 });
    fireEvent.click(screen.getByLabelText('المرتجع من شركة الشحن إله مهلة وبوكت لحاله'));
    const off = onChange.mock.calls.at(-1)?.[0] as CenterWinback;
    expect('returnsAfterDays' in off).toBe(false);
  });

  it('says how the returned parcel is priced, and offers no price box of its own', async () => {
    mount({ ...base, returnsAfterDays: 3 });
    await waitFor(() => expect(screen.getByText(/بسعر عرض المنتج/)).toBeTruthy());
    expect(document.querySelectorAll('[data-returns-days] input[type="number"]')).toHaveLength(1);
  });
});
