// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmProvider } from '@/components/ui/Confirm';
import { AiDistributionPanel, type AiDistributionAnswer } from './AiDistributionPanel';

/** The AI card of «التوزيع»: it shows the server's words, and a press sends the ids of the suggestions on the screen and nothing else. */

const { apiJson } = vi.hoisted(() => ({ apiJson: vi.fn() }));
vi.mock('@/components/orders/OrderRef', () => ({ OrderRef: ({ number }: { number: string }) => <bdi>{number}</bdi> }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => apiJson(...a) }));

const row = (id: string, ready: boolean) => ({
  id, orderId: `order-${id}`, orderNumber: `TEST-${id}`, agentName: 'ألف', bucketAr: 'جديد', atAr: ready ? null : '18:00', ready, discountAr: null, reason: `سبب ${id}`,
  status: 'SUGGESTED' as const, statusAr: 'اقتراح بانتظارك', whyAr: null, createdAt: '2026-11-30T09:00:00.000Z', decidedByName: null,
});

const answer = (over: Partial<AiDistributionAnswer> = {}, aiOn = true): AiDistributionAnswer => ({
  canAsk: true,
  canApply: true,
  ai: { aiOn, modeAr: aiOn ? 'ذكي' : 'بالقواعد', lineAr: aiOn ? 'سطر التشغيل' : 'سطر الإطفاء', suggestions: aiOn ? [row('a', true), row('b', true), row('c', false)] : [], log: [], reads: ['يقرأ'], neverBreaks: ['لا يكسر'] },
  ...over,
});

const mount = () => render(<ConfirmProvider><AiDistributionPanel /></ConfirmProvider>);
const posts = () => apiJson.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST');
const bodyOf = (call: unknown[]) => JSON.parse(String((call[1] as RequestInit).body));

beforeEach(() => {
  apiJson.mockReset();
  apiJson.mockImplementation(async (_url: string, init?: RequestInit) => (init?.method === 'POST' ? { messageAr: 'تمام', ai: answer().ai } : answer()));
});
afterEach(cleanup);

describe('the AI card', () => {
  it('shows each suggestion with its order, agent and reason, and «نفّذ الاقتراح» only where its time has come', async () => {
    mount();
    expect(await screen.findByText('ليش: سبب a')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'نفّذ الاقتراح' })).toHaveLength(2);
    expect(screen.getByText('بينفتح التنفيذ الساعة 18:00')).toBeTruthy();
  });

  it('one press sends that one id', async () => {
    mount();
    fireEvent.click((await screen.findAllByRole('button', { name: 'نفّذ الاقتراح' }))[1]);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0][0]).toBe('/api/confirmation/ai-distribution/apply');
    expect(bodyOf(posts()[0])).toEqual({ ids: ['b'] });
  });

  it('«خلّي الذكاء يوزّع» asks first, then sends the ready ids on the screen — and nothing when she says no', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'خلّي الذكاء يوزّع (2)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'إلغاء' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'وزّع' })).toBeNull());
    expect(posts()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'خلّي الذكاء يوزّع (2)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'وزّع' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(bodyOf(posts()[0])).toEqual({ ids: ['a', 'b'] });
  });

  it('switched off: the server’s line, and no button at all', async () => {
    apiJson.mockResolvedValue(answer({}, false));
    mount();
    expect(await screen.findByText('سطر الإطفاء')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'اسأل الذكاء' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'نفّذ الاقتراح' })).toBeNull();
  });

  it('who may only look gets no button', async () => {
    apiJson.mockResolvedValue(answer({ canAsk: false, canApply: false }));
    mount();
    await screen.findByText('ليش: سبب a');
    expect(screen.queryByRole('button', { name: 'نفّذ الاقتراح' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'اسأل الذكاء' })).toBeNull();
  });
});
