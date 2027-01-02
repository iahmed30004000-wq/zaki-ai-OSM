// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * «ربط منتج بالحملات» (26/12): the proposals are READ from the server, the person ticks, and only the ticked ones are written through the bulk
 * door. The number «أقل عدد حروف للمطابقة» is hers and travels to the proposals. Nothing is written by asking for proposals.
 */
const { api, toast } = vi.hoisted(() => ({ api: vi.fn(), toast: { done: vi.fn(), failed: vi.fn() } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }));
vi.mock('@/components/shell/BulkBar', () => ({ BulkBar: ({ show, children }: { show: boolean; children: React.ReactNode }) => (show ? <div>{children}</div> : null) }));

import { CampaignsBoard, type BoardCampaign } from './CampaignsBoard';

const camp = (id: string, name: string, product: BoardCampaign['product']): BoardCampaign => ({
  id, name, code: id, status: 'ACTIVE', platform: 'META', adAccount: { id: 'acc' }, product, duplicateOf: null,
  money: { spend: 10, revenue: 0, net: -10, roas: 0, costPerDelivered: null, costPerOrder: null }, funnel: { brought: 0, delivered: 0 },
});
const proposals = {
  minChars: 4, limits: { min: 2, max: 20, default: 4 }, withoutProduct: 2,
  products: [{ id: 'p1', name: 'ماء الكمأة' }, { id: 'p2', name: 'كريم الشعر' }],
  suggestions: [{ campaignId: 'a', productId: 'p1', productName: 'ماء الكمأة' }],
};

function draw(over: Partial<React.ComponentProps<typeof CampaignsBoard>> = {}) {
  const onProductsLinked = vi.fn();
  render(
    <CampaignsBoard
      mayManage
      campaigns={[camp('a', 'SY | ماء الكمأة', null), camp('b', 'حملة عامة', null), camp('c', 'عندها منتج', { id: 'p2' })]}
      insights={null} duplicates={0} currency="USD" statuses={[]} platforms={[]} accounts={[]}
      renderCard={(c) => <div>{c.name}</div>} onReorder={vi.fn(async () => {})} onBulkDelete={vi.fn(async () => {})} onMerge={vi.fn(async () => {})}
      onProductsLinked={onProductsLinked}
      {...over}
    />
  );
  return { onProductsLinked };
}

beforeEach(() => { vi.clearAllMocks(); api.mockImplementation(async (url: string) => (String(url).includes('product-suggestions') ? proposals : { set: 1, skipped: [] })); });
afterEach(cleanup);

describe('the panel', () => {
  it('is drawn only for «إدارة الحملات», only when the screen passes the hook, and only while some campaign has no product', () => {
    draw({ mayManage: false });
    expect(screen.queryByText(/ربط منتج بالحملات/)).toBeNull();
    cleanup();
    draw({ onProductsLinked: undefined });
    expect(screen.queryByText(/ربط منتج بالحملات/)).toBeNull();
    cleanup();
    draw({ campaigns: [camp('c', 'عندها منتج', { id: 'p2' })] });
    expect(screen.queryByText(/ربط منتج بالحملات/)).toBeNull();
    cleanup();
    draw();
    expect(screen.getByText('ربط منتج بالحملات (2 بلا منتج)')).toBeTruthy();
    expect(api).not.toHaveBeenCalled(); // closed: it asks nothing
  });

  it('asking for proposals sends HER number and writes nothing; the proposal arrives ticked', async () => {
    draw();
    fireEvent.click(screen.getByText('ربط منتج بالحملات (2 بلا منتج)'));
    fireEvent.change(screen.getByLabelText('أقل عدد حروف للمطابقة'), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'اقترح منتجات من الأسماء' }));
    await screen.findByLabelText('اربط SY | ماء الكمأة');
    expect(api).toHaveBeenCalledTimes(1);
    expect(String(api.mock.calls[0][0])).toBe('/api/growth/campaigns/product-suggestions?minChars=6');
    expect((screen.getByLabelText('اربط SY | ماء الكمأة') as HTMLInputElement).checked).toBe(true);
    expect(api.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(false);
  });

  it('writes only the ticked proposals, with the product she left on each row, then reads the list again', async () => {
    const { onProductsLinked } = draw();
    fireEvent.click(screen.getByText('ربط منتج بالحملات (2 بلا منتج)'));
    fireEvent.click(screen.getByRole('button', { name: 'اقترح منتجات من الأسماء' }));
    await screen.findByLabelText('اربط SY | ماء الكمأة');
    fireEvent.change(screen.getByLabelText('منتج SY | ماء الكمأة'), { target: { value: 'p2' } });
    api.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'اربط المؤشَّر (1)' }));
    await waitFor(() => expect(onProductsLinked).toHaveBeenCalledTimes(1));
    const [url, init] = api.mock.calls[0] as [string, { method: string; body: string }];
    expect(url).toBe('/api/growth/campaigns/bulk');
    expect(JSON.parse(init.body)).toEqual({ action: 'setProducts', items: [{ id: 'a', productId: 'p2' }] });
  });

  it('NEGATIVE: a proposal she un-ticks is not written, and with none ticked the button is grey', async () => {
    draw();
    fireEvent.click(screen.getByText('ربط منتج بالحملات (2 بلا منتج)'));
    fireEvent.click(screen.getByRole('button', { name: 'اقترح منتجات من الأسماء' }));
    fireEvent.click(await screen.findByLabelText('اربط SY | ماء الكمأة'));
    expect((screen.getByRole('button', { name: 'اربط المؤشَّر (0)' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('the cards she ticked on the list can be linked to ONE product she picks', async () => {
    const { onProductsLinked } = draw();
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'حدد حملة عامة' })[0]);
    fireEvent.click(screen.getByText('ربط منتج بالحملات (2 بلا منتج)'));
    fireEvent.click(screen.getByRole('button', { name: 'اقترح منتجات من الأسماء' }));
    await screen.findByLabelText('منتج للمحدد');
    fireEvent.change(screen.getByLabelText('منتج للمحدد'), { target: { value: 'p2' } });
    api.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'اربط المحدد' }));
    await waitFor(() => expect(onProductsLinked).toHaveBeenCalled());
    expect(JSON.parse((api.mock.calls[0][1] as { body: string }).body)).toEqual({ action: 'setProducts', items: [{ id: 'b', productId: 'p2' }] });
    void within;
  });
});
