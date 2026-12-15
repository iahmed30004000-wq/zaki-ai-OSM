// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

/**
 * DEFINITION OF DONE — the form of «الاستلام كان غلط» (matching fix 4, 13/12).
 * What must work: with `correctReceipt` the dialog says what the press does to the shelf and the receipt, asks a reason of five real characters, will not submit
 * a split that is not partial (nothing kept / everything kept), and sends the reason inside `viaStatement.correctReturnReceipt`. Without the prop nothing changes.
 */
const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));
import { DeliverDialog } from './DeliverDialog';

const ITEMS = [{ id: 'i1', productName: 'ماء الكمأ', quantity: 2, freeQuantity: 1, unitPrice: 10, discountShare: 0 }];

const open = async (correctReceipt: boolean) => {
  apiJson.mockImplementation(async (url: string, init?: { body?: string }) => {
    if (url.startsWith('/api/orders/')) return { order: { items: ITEMS } };
    const body = JSON.parse(init?.body ?? '{}');
    if (body.preview) return { preview: { goods: 20, addOns: 0, fee: 5, collected: 25, anythingTaken: true } };
    return { message: 'تمّ' };
  });
  render(
    <DeliverDialog
      order={{ id: 'o1', orderNumber: 'SY1-2026-1062', merchantRef: null, currency: 'SYP' }}
      viaStatement="st1"
      correctReceipt={correctReceipt}
      onClose={() => {}}
      onDone={() => {}}
    />
  );
  await waitFor(() => screen.getByDisplayValue('3'));
};
const submit = () => screen.getByRole('button', { name: /تسليم|مرتجع/ }) as HTMLButtonElement;

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('the delivery form in correction mode', () => {
  it('says what it does and asks a reason; the partial split with a reason sends one request carrying it', async () => {
    await open(true);
    expect(screen.getByText(/المستودع استلم هالطرد كامل/)).toBeTruthy();
    expect(screen.getByText(/حركة عكسية موثّقة/)).toBeTruthy();
    // everything kept (the default): not a partial split
    expect(submit().disabled).toBe(true);
    await userEvent.clear(screen.getByRole('spinbutton'));
    await userEvent.type(screen.getByRole('spinbutton'), '2');
    // a split, but no reason yet
    expect(submit().disabled).toBe(true);
    await userEvent.type(screen.getByPlaceholderText(/الشركة سلّمت قطعتين/), 'الشركة سلّمت قطعتين وانرجعت وحدة');
    await waitFor(() => expect(submit().disabled).toBe(false));
    await userEvent.click(submit());
    await waitFor(() => expect(apiJson.mock.calls.some(([, i]) => i?.body && !JSON.parse(i.body).preview && JSON.parse(i.body).viaStatement)).toBe(true));
    const body = JSON.parse(apiJson.mock.calls.map(([, i]) => i?.body).filter((b) => b && !JSON.parse(b).preview).at(-1));
    expect(body.viaStatement).toEqual({ statementId: 'st1', correctReturnReceipt: { reason: 'الشركة سلّمت قطعتين وانرجعت وحدة' } });
    expect(body.lines).toEqual([{ itemId: 'i1', deliveredQty: 2 }]);
  });

  it('nothing kept is not a partial split either', async () => {
    await open(true);
    await userEvent.clear(screen.getByRole('spinbutton'));
    await userEvent.type(screen.getByRole('spinbutton'), '0');
    await userEvent.type(screen.getByPlaceholderText(/الشركة سلّمت قطعتين/), 'سبب مكتوب كامل');
    expect(submit().disabled).toBe(true);
  });

  it('without the prop the form is exactly the plain one: no reason field, request carries only the statement', async () => {
    await open(false);
    expect(screen.queryByText(/سبب تصحيح الاستلام/)).toBeNull();
    await userEvent.click(submit());
    await waitFor(() => expect(apiJson.mock.calls.some(([, i]) => i?.body && !JSON.parse(i.body).preview)).toBe(true));
    const body = JSON.parse(apiJson.mock.calls.map(([, i]) => i?.body).filter((b) => b && !JSON.parse(b).preview).at(-1));
    expect(body.viaStatement).toEqual({ statementId: 'st1' });
  });
});
