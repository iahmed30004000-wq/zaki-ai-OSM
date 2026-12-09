// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * «تسليم جزئي» ON THE MATCHING CARD (8/12) — THE SCREEN. The button opens the EXISTING form (`DeliverDialog`) and the press carries the
 * statement's id; the card draws the button only for somebody holding BOTH `ops.deliver` and `ops.undo_delivery`, and only on a
 * statement whose matching is not closed (an approved one too).
 */
const calls = vi.hoisted(() => ({ list: [] as { url: string; body: Record<string, unknown> | null }[] }));
vi.mock('@/lib/api-client', () => ({
  apiJson: async (url: string, init?: { body?: string }) => {
    const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    calls.list.push({ url, body });
    if (url.startsWith('/api/orders/')) return { order: { items: [{ id: 'i1', productName: 'هودي', quantity: 2, freeQuantity: 0, unitPrice: 10, discountShare: 0 }] } };
    if (body?.preview) return { preview: { goods: 10, fee: 2.5, collected: 12.5, anythingTaken: true } };
    return { message: 'تسليم جزئي — تم' };
  },
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: vi.fn(), failed: vi.fn(), warn: vi.fn() }) }));

import { PartialDeliveryButton } from './PartialDeliveryButton';

afterEach(() => {
  cleanup();
  calls.list = [];
});

describe('the card’s «تسليم جزئي»', () => {
  it('opens the existing form and sends the press with the statement id', async () => {
    const done = vi.fn();
    render(<PartialDeliveryButton statementId="st-1" order={{ id: 'o-1', orderNumber: 'ORD-1', merchantRef: 'MR-1' }} currency="JOD" onDone={done} />);
    fireEvent.click(screen.getByText('تسليم جزئي'));
    await waitFor(() => expect(screen.getByText('هودي')).toBeTruthy());
    fireEvent.click(screen.getAllByRole('button').find((b) => (b as HTMLButtonElement).type === 'submit' && !!b.textContent)!);
    await waitFor(() => expect(calls.list.some((c) => c.url === '/api/ops/tracking/deliver' && !c.body?.preview)).toBe(true));
    await waitFor(() => expect(done).toHaveBeenCalled());
    const press = calls.list.find((c) => c.url === '/api/ops/tracking/deliver' && !c.body?.preview);
    expect(press?.body).toMatchObject({ orderId: 'o-1', viaStatement: { statementId: 'st-1' } });
  });
  it('the tracking screens’ own use of the form sends no statement id', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/screens/TrackingScreen.tsx'), 'utf8');
    expect(src).not.toContain('viaStatement');
  });
});

describe('who sees it, and where', () => {
  const screenSrc = readFileSync(join(process.cwd(), 'src/components/screens/finance/MatchingScreen.tsx'), 'utf8');
  it('both keys, and a statement whose MATCHING is not closed — an approved one too (8/12)', () => {
    expect(screenSrc).toContain("userCan(currentUser, 'ops.deliver') && userCan(currentUser, 'ops.undo_delivery')");
    expect(screenSrc).toContain('partialable={mayPartial && !!statement && !closed}');
    expect(screenSrc).not.toMatch(/partialable=\{[^}]*isApproved/);
  });
  it('only on the «فرق في المبلغ» card', () => {
    expect(screenSrc.match(/partialable=\{/g)).toHaveLength(1);
    const at = screenSrc.indexOf('partialable={');
    expect(screenSrc.slice(at - 300, at + 300)).toContain('swappable={mayReview');
  });
});
