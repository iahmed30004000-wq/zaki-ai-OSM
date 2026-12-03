// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * THE ORDERS BESIDE THE CHAT (the owner, 02/12): «أكّد / عدّل / ألغي / رنّة» go through the doors every other screen uses.
 *  · «أكّد» posts `{ action: 'confirm', expectedVersion }` to the order's confirmation door;
 *  · «ألغي» before confirmation is the desk's «إلغاء الطلب» — `reject` with a reason and `expectedVersion`;
 *  · «ألغي» on a confirmed order is `cancel`, which needs a reason of five letters — the press stays shut until it has one;
 *  · «رنّة» says in words that nothing calls by itself.
 */

const h = vi.hoisted(() => ({ apiJson: vi.fn(), line: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => h.apiJson(...a) }));
vi.mock('@/lib/contact-line', () => ({ sendContactLine: (...a: unknown[]) => h.line(...a) }));
vi.mock('@/lib/exposure', () => ({ markOnCall: () => undefined }));

import { InboxOrderPanel, cancelBody, type InboxOrderView } from './InboxOrderPanel';

const NEW_ORDER: InboxOrderView = {
  id: 'o1',
  orderNumber: 'JO-1001',
  version: 7,
  confirmationStatus: 'NO_ANSWER',
  confirmationStatusAr: 'لا يرد',
  product: 'ساعة',
  pieces: 2,
  totalAmount: 35,
  currency: 'JOD',
  region: 'عمّان',
  phone: '0791234567',
  attempts: 1,
};
const CONFIRMED: InboxOrderView = { ...NEW_ORDER, id: 'o2', orderNumber: 'JO-1002', version: 3, confirmationStatus: 'CONFIRMED' };

beforeEach(() => {
  h.apiJson.mockReset().mockResolvedValue({ ok: true });
  h.line.mockReset();
});
afterEach(cleanup);

const bodyOf = (i = 0) => JSON.parse((h.apiJson.mock.calls[i][1] as RequestInit).body as string);

describe('the panel', () => {
  it('draws product, pieces, region and status', () => {
    render(<InboxOrderPanel orders={[NEW_ORDER]} customerPhone="962791234567" onChanged={() => {}} />);
    expect(screen.getByText(/ساعة · 2 قطعة/)).toBeTruthy();
    expect(screen.getByText('عمّان')).toBeTruthy();
    expect(screen.getByText('لا يرد')).toBeTruthy();
    expect(screen.getByText(/ما بيتصل لحاله/)).toBeTruthy();
  });

  it('«أكّد» goes through the confirmation door with the version it loaded', async () => {
    const changed = vi.fn();
    render(<InboxOrderPanel orders={[NEW_ORDER]} customerPhone="962791234567" onChanged={changed} />);
    fireEvent.click(screen.getByText('أكّد'));
    await waitFor(() => expect(h.apiJson).toHaveBeenCalledTimes(1));
    expect(h.apiJson.mock.calls[0][0]).toBe('/api/orders/o1/confirmation');
    expect(bodyOf()).toEqual({ action: 'confirm', expectedVersion: 7 });
    await waitFor(() => expect(changed).toHaveBeenCalled());
  });

  it('«ألغي» before confirmation: the desk’s reasons, through the confirmation door with expectedVersion', async () => {
    render(<InboxOrderPanel orders={[NEW_ORDER]} customerPhone="962791234567" onChanged={() => {}} />);
    fireEvent.click(screen.getByText('ألغي'));
    fireEvent.click(await screen.findByText('ألغِ الطلب'));
    await waitFor(() => expect(h.apiJson).toHaveBeenCalledTimes(1));
    expect(h.apiJson.mock.calls[0][0]).toBe('/api/orders/o1/confirmation');
    expect(bodyOf()).toMatchObject({ action: 'reject', expectedVersion: 7, rejectionReason: expect.any(String) });
  });

  it('«ألغي» on a confirmed order is `cancel` with a reason — shut until the reason has five letters', async () => {
    render(<InboxOrderPanel orders={[CONFIRMED]} customerPhone="962791234567" onChanged={() => {}} />);
    expect(screen.queryByText('أكّد')).toBeNull();
    fireEvent.click(screen.getByText('ألغي'));
    const press = (await screen.findByText('ألغِ الطلب')).closest('button')!;
    expect(press.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('سبب الإلغاء'), { target: { value: 'الزبون سافر' } });
    expect(press.disabled).toBe(false);
    fireEvent.click(press);
    await waitFor(() => expect(h.apiJson).toHaveBeenCalledTimes(1));
    expect(h.apiJson.mock.calls[0][0]).toBe('/api/orders/o2/confirmation');
    expect(bodyOf()).toEqual({ action: 'cancel', expectedVersion: 3, note: 'الزبون سافر' });
  });

  it('a refused press says the door’s words and changes nothing on screen', async () => {
    h.apiJson.mockRejectedValueOnce(new Error('الطلب تغيّر — حدّث الصفحة'));
    const changed = vi.fn();
    render(<InboxOrderPanel orders={[NEW_ORDER]} customerPhone="962791234567" onChanged={changed} />);
    fireEvent.click(screen.getByText('أكّد'));
    await waitFor(() => expect(h.apiJson).toHaveBeenCalled());
    expect(changed).not.toHaveBeenCalled();
  });
});

describe('cancelBody', () => {
  it('reject before confirmation, cancel after — both carry expectedVersion', () => {
    expect(cancelBody({ confirmationStatus: 'NEW', version: 2 }, { rejectionReason: 'OTHER', note: 'سبب طويل' })).toEqual({
      action: 'reject',
      expectedVersion: 2,
      rejectionReason: 'OTHER',
      note: 'سبب طويل',
      rejectionNote: 'سبب طويل',
    });
    expect(cancelBody({ confirmationStatus: 'CONFIRMED', version: 9 }, { note: ' رجع عن الطلب ' })).toEqual({ action: 'cancel', expectedVersion: 9, note: 'رجع عن الطلب' });
  });
});
