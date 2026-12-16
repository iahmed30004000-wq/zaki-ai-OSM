// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * «استيراد طلبات من ملف» — EACH ROW IS ONE ORDER, HOWEVER MANY TIMES IT IS SENT (F-04 · A-010).
 *
 * Every row is its own `POST /api/orders`, and a row that timed out stays on screen as failed so «استورد» sends it again. Each row
 * travels under its own `Idempotency-Key`; the row sent again goes under the key it went with the first time, so a row the server
 * had made after all is answered with that order, never made twice.
 *
 * Setup copied from `the-import-dialog-has-the-delivery-box.test.tsx`. Fake values only.
 */

vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn(), apiJson: vi.fn() }));

import { apiFetch, apiJson } from '@/lib/api-client';
import { ImportOrdersDialog } from './ImportOrdersDialog';

const apiFetchMock = vi.mocked(apiFetch);
const apiJsonMock = vi.mocked(apiJson);

const TIMED_OUT = 'انتهت مهلة الطلب. تحقق من الاتصال وحاول مجدداً.';
const COUNTS = { total: 2, importable: 2, problems: 0, duplicatesInFile: 0, alreadyOrdered: 0, blocked: 0 };
const serverRow = (line: number, phone: string) => ({
  line,
  values: {
    customerName: 'زبون تجريبي', customerPhone: phone, customerAltPhone: '', customerAddress: 'حمص — شارع تجريبي',
    customerCity: '', productName: 'كريم', quantity: '1', sellingPrice: '', notes: '',
  },
  phone, quantity: 1, sellingPrice: 20 as number | null,
  problems: [] as Array<{ field: string; kind: string; ar: string }>,
  duplicateOfLine: null, blocked: false, existingOrder: null,
  productId: '11111111-1111-4111-8111-111111111111', productLabel: 'كريم', importable: true,
});

beforeEach(() => {
  apiFetchMock.mockReset();
  apiJsonMock.mockReset();
  apiFetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ rows: [serverRow(2, '0999000001'), serverRow(3, '0999000002')], counts: COUNTS, recentDays: 14 }),
  } as unknown as Response);
});
afterEach(cleanup);

const sent = () =>
  apiJsonMock.mock.calls.map((c) => {
    const init = c[1] as RequestInit;
    return { phone: JSON.parse(String(init.body)).customerPhone as string, key: new Headers((init.headers ?? {}) as HeadersInit).get('Idempotency-Key') };
  });

const fileOf = (rows: unknown[]) =>
  apiFetchMock.mockResolvedValue({ ok: true, json: async () => ({ rows, counts: COUNTS, recentDays: 14 }) } as unknown as Response);

async function upload(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(['x'], 'orders.csv', { type: 'text/csv' }));
  await screen.findByText(/جاهز/);
}

describe('the import dialog: one key per row', () => {
  it('two rows the same in every cell but their line are two orders: two keys', async () => {
    fileOf([serverRow(2, '0999000001'), serverRow(3, '0999000001')]);
    apiJsonMock.mockResolvedValue({});
    const onDone = vi.fn();
    render(<ImportOrdersDialog onClose={() => {}} onDone={onDone} />);
    const user = userEvent.setup();
    await upload(user);
    await user.click(screen.getByText(/استورد 2 طلباً/));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(2));
    const [a, b] = sent();
    expect(a.phone).toBe(b.phone);
    expect(a.key).toBeTruthy();
    expect(b.key).toBeTruthy();
    expect(a.key).not.toBe(b.key);
  });

  // The dialog offers no second upload once a file is read: reading it again is closing the dialog and opening it again.
  it('the same file read again is a new reading: the same row takes a new key', async () => {
    fileOf([serverRow(2, '0999000001')]);
    let tries = 0;
    apiJsonMock.mockImplementation(async () => {
      if (++tries === 1) throw new Error(TIMED_OUT);
      return {};
    });
    const onDone = vi.fn();
    const view = render(<ImportOrdersDialog onClose={() => {}} onDone={onDone} />);
    const user = userEvent.setup();
    await upload(user);
    await user.click(screen.getByText(/استورد 1 طلباً/));
    await screen.findByText(/أُنشئ 0 من 1/);
    view.unmount();
    render(<ImportOrdersDialog onClose={() => {}} onDone={onDone} />);
    await upload(user);
    await user.click(screen.getByText(/استورد 1 طلباً/));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(1));
    const [first, afterReupload] = sent();
    expect(first.key).toBeTruthy();
    expect(afterReupload.key).toBeTruthy();
    expect(afterReupload.key).not.toBe(first.key);
  });

  it('the door’s replay of a row made after all (`Idempotent-Replay: true`) counts as made', async () => {
    fileOf([serverRow(2, '0999000001')]);
    let tries = 0;
    // `apiJson` hands back the parsed body: a replay is the first answer, a success like any other.
    apiJsonMock.mockImplementation(async () => {
      if (++tries === 1) throw new Error(TIMED_OUT);
      return { success: true, order: { id: 'o-1', orderNumber: 'ORD-26-0001' } };
    });
    const onDone = vi.fn();
    render(<ImportOrdersDialog onClose={() => {}} onDone={onDone} />);
    const user = userEvent.setup();
    await upload(user);
    await user.click(screen.getByText(/استورد 1 طلباً/));
    await screen.findByText(/أُنشئ 0 من 1/);
    await user.click(screen.getByText(/استورد 1 طلباً/));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(1));
    const [first, again] = sent();
    expect(again.key).toBe(first.key);
  });

  it('each row has its own key, and the row that timed out is sent again under the SAME key', async () => {
    // Row 2 is made; row 3 times out in the browser (the server may have made it), then answers on the second import.
    let row3 = 0;
    apiJsonMock.mockImplementation(async (_url: unknown, init?: unknown) => {
      const body = JSON.parse(String((init as RequestInit).body));
      if (body.customerPhone === '0999000002' && ++row3 === 1) throw new Error(TIMED_OUT);
      return {};
    });
    const onDone = vi.fn();
    render(<ImportOrdersDialog onClose={() => {}} onDone={onDone} />);
    const user = userEvent.setup();
    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(['x'], 'orders.csv', { type: 'text/csv' }));
    await screen.findByText(/جاهز/);

    await user.click(screen.getByText(/استورد 2 طلباً/));
    await screen.findByText(/أُنشئ 1 من 2/);
    await user.click(screen.getByText(/استورد 1 طلباً/));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(1));

    const [a, b, again] = sent();
    expect(sent()).toHaveLength(3);
    expect(a.phone).toBe('0999000001');
    expect(b.phone).toBe('0999000002');
    expect(again.phone).toBe('0999000002');
    expect(a.key).toBeTruthy();
    expect(b.key).toBeTruthy();
    expect(a.key).not.toBe(b.key);
    expect(again.key).toBe(b.key);
  });
});
