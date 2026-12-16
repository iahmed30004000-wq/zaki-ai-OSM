// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * A BUTTON SAYS WHAT THE DOOR SAID (AU-F05-1, the «Sweep» of F-05).
 *
 * The kit's `Button` draws a tick when the promise its `onClick` returned RESOLVES, and a shake when it REJECTS. About thirty save
 * handlers caught the door's refusal, wrote the reason on the screen, and then resolved — so the press that saved nothing ended in
 * a tick beside the sentence that said it failed. Each now hands the refusal back after showing it.
 *
 * Five real renders from five folders (settings · screens/users · production · confirmation · apps): the door refuses, the button is
 * pressed, the reason is on the screen, the button shakes, and no tick is drawn. Nothing about what is sent changes; one save the
 * door took still ticks, so the change is the refusal only.
 */

const { apiJson, apiFetch, confirmMock, toast } = vi.hoisted(() => ({
  apiJson: vi.fn(),
  apiFetch: vi.fn(),
  confirmMock: vi.fn(),
  toast: { done: vi.fn(), failed: vi.fn(), warn: vi.fn(), info: vi.fn(), show: vi.fn() },
}));
vi.mock('@/lib/api-client', () => ({
  apiJson: (...a: unknown[]) => apiJson(...a),
  apiFetch: (...a: unknown[]) => apiFetch(...a),
}));
vi.mock('@/components/ui/Confirm', () => ({ useConfirm: () => confirmMock }));
vi.mock('@/components/ui/Toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/Toast')>()),
  useToast: () => toast,
}));

import { WrongNumberSourcesCard } from './settings/WrongNumberSourcesCard';
import { UserNameField } from './screens/users/UserNameField';
import { BatchCostDialog } from './production/BatchCostDialog';
import { DeskPersonCheck } from './confirmation/DeskPersonCheck';
import { SystemTokensPanel } from './apps/SystemTokensPanel';

/** The tick is the label hidden (`invisible`) with no spinner beside it; the shake is `sys-shake` on the control. */
const ticked = (b: HTMLElement) => !b.getAttribute('aria-busy') && b.querySelector('span.invisible') !== null;
async function saysRefused(b: HTMLElement) {
  await waitFor(() => expect(b.className, 'الزرّ ما اهتزّ: الرفض لازم يبان على الزرّ اللي انضغط').toContain('sys-shake'));
  expect(ticked(b), 'الزرّ رسم ✓ مع إنو الباب رفض').toBe(false);
}
async function saysDone(b: HTMLElement) {
  await waitFor(() => expect(ticked(b)).toBe(true));
  expect(b.className).not.toContain('sys-shake');
}
const press = (b: HTMLElement) =>
  act(async () => {
    fireEvent.click(b);
  });

beforeEach(() => {
  confirmMock.mockReset();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  apiFetch.mockReset();
  apiJson.mockReset();
});

describe('settings › «رقم خاطئ» card', () => {
  const view = { canManage: true, sources: ['MODERATOR'], defaults: ['MODERATOR'], sentence: 'جملة' };

  it('a refused save shows the sentence and shakes — no tick', async () => {
    apiJson.mockResolvedValueOnce(view).mockRejectedValueOnce(new Error('القائمة أطول من اللازم'));
    render(<WrongNumberSourcesCard />);
    const save = await screen.findByRole('button', { name: 'احفظ' });
    await press(save);
    expect(await screen.findByText('القائمة أطول من اللازم')).toBeTruthy();
    await saysRefused(save);
  });

  it('a save the door took still ticks', async () => {
    apiJson.mockResolvedValueOnce(view).mockResolvedValueOnce({ sources: ['MODERATOR'] });
    render(<WrongNumberSourcesCard />);
    const save = await screen.findByRole('button', { name: 'احفظ' });
    await press(save);
    await screen.findByText('انحفظ');
    await saysDone(save);
  });
});

describe('screens/users › the employee name field', () => {
  const door = (status: number, body: Record<string, unknown>) =>
    apiFetch.mockImplementation(async () => {
      const res = { ok: status < 300, status, json: async () => body, clone: () => res };
      return res;
    });

  it('a refused rename shows the server’s sentence and shakes — no tick', async () => {
    door(400, { error: 'الاسم لازم يكون بين 2 و60 حرف' });
    render(<UserNameField userId="u1" initial="موظفة تجريبية" canEdit />);
    fireEvent.change(screen.getByLabelText('اسم الموظف'), { target: { value: 'ب' } });
    const save = screen.getByRole('button', { name: 'حفظ الاسم' });
    await press(save);
    expect(await screen.findByText('الاسم لازم يكون بين 2 و60 حرف')).toBeTruthy();
    await saysRefused(save);
  });
});

describe('production › the batch cost dialog', () => {
  const batch = {
    id: 'b1',
    batchNumber: 'B-1',
    quantityProduced: 10,
    quantitySold: 0,
    manufacturingCost: 1,
    packagingCost: 1,
    rawMaterialCost: 1,
    otherCosts: 0,
    costPerUnit: 0.3,
    totalProductionCost: 3,
  };

  it('a refused cost says why in the toast, stays open, and shakes — no tick', async () => {
    apiJson.mockRejectedValueOnce(new Error('التشغيلة مقفلة'));
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(<BatchCostDialog batch={batch} onSaved={onSaved} onClose={onClose} />);
    const save = await screen.findByRole('button', { name: 'احفظ الكلفة' });
    await press(save);
    await waitFor(() => expect(toast.failed).toHaveBeenCalledWith('التشغيلة مقفلة'));
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await saysRefused(save);
  });
});

describe('confirmation › «افحص موظفة»', () => {
  it('a refused check shows the sentence and shakes — no tick', async () => {
    apiJson.mockRejectedValueOnce(new Error('ما إلك صلاحية الفحص'));
    render(<DeskPersonCheck people={[{ id: 'u1', name: 'موظفة تجريبية' }]} />);
    fireEvent.change(screen.getByLabelText('الموظفة'), { target: { value: 'u1' } });
    const check = screen.getByRole('button', { name: 'افحص' });
    await press(check);
    expect(await screen.findByText('ما إلك صلاحية الفحص')).toBeTruthy();
    await saysRefused(check);
  });
});

describe('apps › stopping a system key', () => {
  it('a refused stop shows the sentence and shakes — no tick', async () => {
    apiJson.mockResolvedValue({
      scopeCatalog: [],
      repliesScopes: [],
      defaultDays: 90,
      tokens: [
        {
          id: 'a1',
          name: 'مفتاح الاختبار',
          system: 'replies',
          prefix: 'zk_a1',
          scopes: ['orders:read'],
          rateLimitPerMin: 60,
          expiresAt: null,
          lastUsedAt: null,
          createdAt: '2026-10-01T00:00:00.000Z',
          state: 'ACTIVE',
        },
      ],
    });
    apiFetch.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    confirmMock.mockResolvedValue(true);
    render(<SystemTokensPanel />);
    await screen.findByText('مفتاح الاختبار');
    const stop = screen.getByRole('button', { name: 'أوقفه' });
    await press(stop);
    expect(await screen.findByText('تعذر إيقاف المفتاح')).toBeTruthy();
    await saysRefused(stop);
  });
});
