// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * «صلّح الطلب» (8/12) — THE BUTTON AND ITS ROAD. It opens the case's plan, its first step is the EXISTING dialog at the EXISTING door (the return taken back
 * at `undo-return`), and after it the card's own delivery form opens with the statement id — all from doors that were already there. No door of its own,
 * no wallet anywhere in it.
 */
const calls = vi.hoisted(() => ({ list: [] as { url: string; body: Record<string, unknown> | null }[] }));
vi.mock('@/lib/api-client', () => ({
  apiJson: async (url: string, init?: { body?: string }) => {
    const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    calls.list.push({ url, body });
    if (url === '/api/ops/tracking/undo-return') {
      if (body?.action === 'undo') return { undone: true, message: 'اتراجع عن مرتجع الطلب — رجع «مشحون»' };
      return { orderNumber: 'ORD-1', courier: 'الباشا', allowed: true, refusal: null, fingerprint: 'b'.repeat(24), from: 'RETURNED', to: 'SHIPPED', lines: [], stays: [] };
    }
    if (url.startsWith('/api/orders/')) return { order: { items: [{ id: 'i1', productName: 'هودي', quantity: 2, freeQuantity: 0, unitPrice: 10, discountShare: 0 }] } };
    return { message: 'تم' };
  },
  apiFetch: vi.fn(),
}));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => ({ done: vi.fn(), failed: vi.fn(), warn: vi.fn() }) }));

import { FixOrderButton } from './FixOrderButton';
import { fixPlanOf, FIX_AR } from '@/lib/matching-fix';
import { WHY } from '@/lib/settlement-decisions';

afterEach(() => {
  cleanup();
  calls.list = [];
});

const planA = fixPlanOf({ shippingStatus: 'RETURNED', settlementStatus: 'PENDING_COLLECTION', courierOutcome: 'DELIVERED', acceptedWhy: WHY.amountOnReturn, resolution: null })!;
const ORDER = { id: 'o-1', orderNumber: 'ORD-1', merchantRef: 'MR-1' };

describe('the button', () => {
  it('opens the plan with its steps in order, and the first step opens the existing «تراجع عن المرتجع» dialog (its own door, its own measure)', async () => {
    render(<FixOrderButton plan={planA} statementId="st-1" order={ORDER} currency="JOD" onDone={vi.fn()} />);
    fireEvent.click(screen.getByText(FIX_AR.button));
    expect(screen.getByText(planA.titleAr)).toBeTruthy();
    expect(screen.getAllByText((t) => t.includes(FIX_AR.steps.UNDO_RETURN)).length).toBeGreaterThan(0);
    expect(screen.getByText((t) => t.includes(FIX_AR.steps.RECORD_DELIVERY))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: FIX_AR.steps.UNDO_RETURN }));
    await waitFor(() => expect(calls.list.some((c) => c.url === '/api/ops/tracking/undo-return' && c.body?.action === 'measure')).toBe(true));
  });

  it('a plan with no step to press draws no press button — only its sentence', () => {
    const blocked = fixPlanOf({ shippingStatus: 'RETURN_REQUESTED', settlementStatus: null, courierOutcome: 'DELIVERED', acceptedWhy: WHY.amountOnReturn, resolution: null })!;
    render(<FixOrderButton plan={blocked} statementId="st-1" order={ORDER} currency="JOD" onDone={vi.fn()} />);
    fireEvent.click(screen.getByText(FIX_AR.button));
    expect(screen.getByText(blocked.blockedAr!)).toBeTruthy();
    expect(screen.queryByRole('button', { name: FIX_AR.steps.UNDO_RETURN })).toBeNull();
  });
});

describe('where it lives', () => {
  const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
  it('it is drawn with the card’s other order buttons (same keys, same «not closed» rule), and has no door or wallet of its own', () => {
    const screen_ = src('src/components/screens/finance/MatchingScreen.tsx');
    expect(screen_).toContain('<FixOrderButton');
    const at = screen_.indexOf("key: 'fix'");
    expect(screen_.slice(at - 400, at)).toContain('...(partialable && statementId');
    const strip = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const button = strip(src('src/components/screens/finance/FixOrderButton.tsx')) + strip(src('src/lib/matching-fix.ts'));
    expect(button).not.toMatch(/wallet|apiJson\(|fetch\(/i);
  });
});
