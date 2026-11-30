// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * The expanded row: the journey and the next step are the server's words; «ليش هون» is shown; helper readings show ring and talk seconds;
 * the actions go to the EXISTING doors (transfer, release) with a written reason, and to nothing else; a refusal is said as it came.
 */
const { api, ask } = vi.hoisted(() => ({ api: vi.fn(), ask: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Confirm', () => ({ useAsk: () => ask }));
vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));

import { OrderJourney } from './OrderJourney';

const JOURNEY = {
  orderId: 'o1',
  orderNumber: 'N-1',
  confirmationStatus: 'NO_ANSWER',
  holder: { id: 'u1', name: 'Agent A' },
  issueOpen: false,
  upcoming: { words: 'محاولة 2 من 3 · اليوم 18:00 · عند Agent A', dueAt: null, attempt: { n: 2, of: 3 } },
  why: { kind: 'RULE', words: 'حان موعد إعادة «لا رد»', by: null, at: null },
  events: [{ id: 'e1', kind: 'OWNERSHIP', at: '2026-11-30T09:00:00Z', title: 'استلام الطلب', detail: null, actorName: 'Agent A' }],
  readings: [{ startedAt: '2026-11-30T09:05:00Z', answered: false, ringSeconds: 25, talkSeconds: 0, words: 'ما رد — رنّ 25 ث', by: 'Agent A' }],
};

beforeEach(() => {
  api.mockReset();
  ask.mockReset();
  api.mockImplementation(async (url: string) => (url.includes('/journey') ? JOURNEY : {}));
});
afterEach(cleanup);

describe('the expanded row', () => {
  it('shows the next step, why it is here, the timeline and the reading’s ring seconds', async () => {
    render(<OrderJourney orderId="o1" />);
    expect(await screen.findByText('محاولة 2 من 3 · اليوم 18:00 · عند Agent A')).toBeTruthy();
    expect(screen.getByText(/حان موعد إعادة «لا رد»/)).toBeTruthy();
    expect(screen.getByText(/استلام الطلب/)).toBeTruthy();
    expect(screen.getByText(/ما رد · رنّ 25 ث/)).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/api/confirmation/distribution/journey?orderId=o1');
  });

  it('a refusal of the read is said, not drawn as an empty journey', async () => {
    api.mockRejectedValue(new Error('ما عندك صلاحية'));
    render(<OrderJourney orderId="o1" />);
    expect(await screen.findByText('ما عندك صلاحية')).toBeTruthy();
  });

  it('transfer asks for a reason, then calls the existing transfer door with it — never without a reason', async () => {
    render(<OrderJourney orderId="o1" agents={[{ id: 'u1', name: 'Agent A' }, { id: 'u2', name: 'Agent B' }]} />);
    await screen.findByText(/محاولة 2/);
    // the holder is not offered to herself
    expect(screen.queryByRole('option', { name: 'Agent A' })).toBeNull();
    fireEvent.change(screen.getByLabelText('حوّل لـ'), { target: { value: 'u2' } });
    ask.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole('button', { name: 'حوّل' }));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    expect(api.mock.calls.some((c) => String(c[0]).includes('/transfer'))).toBe(false);
    ask.mockResolvedValueOnce('توزيع المشرف');
    fireEvent.click(screen.getByRole('button', { name: 'حوّل' }));
    await waitFor(() => expect(api.mock.calls.some((c) => String(c[0]) === '/api/orders/o1/transfer')).toBe(true));
    const call = api.mock.calls.find((c) => String(c[0]) === '/api/orders/o1/transfer')!;
    expect(call[1].method).toBe('POST');
    expect(JSON.parse(call[1].body)).toEqual({ targetUserId: 'u2', reason: 'توزيع المشرف' });
  });

  it('return to queue calls the existing release door with the reason; the server’s refusal is shown as it came', async () => {
    render(<OrderJourney orderId="o1" />);
    await screen.findByText(/محاولة 2/);
    ask.mockResolvedValue('رجوع');
    api.mockImplementation(async (url: string) => {
      if (url.includes('/journey')) return JOURNEY;
      throw new Error('الطلب مو بالتأكيد');
    });
    fireEvent.click(screen.getByRole('button', { name: 'رجّعه للطابور' }));
    expect(await screen.findByText('الطلب مو بالتأكيد')).toBeTruthy();
    const call = api.mock.calls.find((c) => String(c[0]).startsWith('/api/orders/o1/claim'))!;
    expect(call[0]).toBe('/api/orders/o1/claim?reason=%D8%B1%D8%AC%D9%88%D8%B9');
    expect(call[1].method).toBe('DELETE');
  });

  it('«صحّح البيانات» only for an order with an open issue; the outcome opens the order’s own window', async () => {
    const { unmount } = render(<OrderJourney orderId="o1" />);
    await screen.findByText(/محاولة 2/);
    expect(screen.queryByText('صحّح البيانات')).toBeNull();
    expect(screen.getByText('سجّل النتيجة').getAttribute('href')).toBe('/orders?highlight=o1');
    unmount();
    api.mockImplementation(async () => ({ ...JOURNEY, issueOpen: true }));
    render(<OrderJourney orderId="o1" />);
    expect((await screen.findByText('صحّح البيانات')).getAttribute('href')).toBe('/confirmation/issues');
  });

  it('a queue order has no «رجّعه للطابور» and no one to hand to when no agents are given', async () => {
    api.mockImplementation(async () => ({ ...JOURNEY, holder: null }));
    render(<OrderJourney orderId="o1" />);
    await screen.findByText(/محاولة 2/);
    expect(screen.queryByRole('button', { name: 'رجّعه للطابور' })).toBeNull();
    expect(screen.queryByLabelText('حوّل لـ')).toBeNull();
  });
});
