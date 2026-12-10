// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';

/**
 * F-05 · A-006 — A REFUSED DECISION LOOKS REFUSED.
 *
 * «تأكيد الطلب» writes the call line first, then asks the confirmation door. When the door refuses:
 *   · the button must not show a tick (its handler used to RESOLVE whether or not the decision was taken);
 *   · the reason must be drawn INSIDE the dialog (it was drawn on the card, behind the backdrop);
 *   · after VERSION_CONFLICT the window reads the order again, and the next press carries the new version;
 *   · one press writes one call line — the retry from the open dialog does not write it again;
 *   · a lost connection is said: «انقطع الاتصال — لم يُحفظ القرار».
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));

import { ConfirmationActions } from './ConfirmationActions';

const reply = (body: unknown, ok = true, status = ok ? 200 : 409) => ({ ok, status, json: async () => body });
const CONFLICT = reply({ errorAr: 'تم تعديل هذا الطلب بواسطة مستخدم آخر. يرجى تحديث الصفحة قبل الحفظ.', code: 'VERSION_CONFLICT' }, false);

let answers: unknown[] = [];
const onRefreshOrder = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  answers = [];
  apiFetch.mockImplementation(async (url: string, init?: { method?: string }) => {
    if (init?.method !== 'POST') return reply({ attempts: [], summary: null });
    if (String(url).endsWith('/contact-attempts')) return reply({});
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next ?? reply({});
  });
});
afterEach(cleanup);

const posts = () =>
  apiFetch.mock.calls
    .filter((c) => (c[1] as { method?: string } | undefined)?.method === 'POST')
    .map((c) => ({ url: String(c[0]), body: JSON.parse(String((c[1] as { body: string }).body)) as Record<string, unknown> }));
const attempts = () => posts().filter((p) => p.url.endsWith('/contact-attempts'));
const confirmations = () => posts().filter((p) => p.url.endsWith('/confirmation'));

function open(version = 3) {
  const order = { id: 'o-1', orderNumber: 'ORD-F05', confirmationStatus: 'IN_PROGRESS', version, regionId: 'r1' };
  const view = render(<ConfirmationActions order={order} ar isRtl onRefreshOrder={onRefreshOrder} />);
  return { view, order };
}
async function openConfirmDialog() {
  fireEvent.click(await screen.findByRole('button', { name: 'تأكيد الطلب' }));
  await screen.findByText(/سيتم تسجيل تأكيد العميل للطلب/);
  return screen.getByRole('dialog');
}
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'تأكيد' }));

describe('a refused «تأكيد»', () => {
  it('the sentence is drawn INSIDE the dialog (once), and the button shows a failure, never a tick', async () => {
    open();
    const dialog = await openConfirmDialog();
    answers.push(reply({ errorAr: 'حدّد المحافظة أولاً', code: 'REGION_REQUIRED' }, false));
    submit();
    const inside = await within(dialog).findByTestId('dialog-feedback');
    expect(inside.textContent).toContain('حدّد المحافظة أولاً');
    // Said once: the card behind the backdrop does not repeat it.
    expect(screen.getAllByText(/حدّد المحافظة أولاً/)).toHaveLength(1);
    // The kit Button flashes its failure state (`sys-shake`) when its handler rejects, and shows a tick (an svg) only when it resolves.
    const btn = within(dialog).getByRole('button', { name: 'تأكيد' });
    await waitFor(() => expect(btn.className).toContain('sys-shake'));
    expect(btn.querySelector('svg')).toBeNull();
  });
});

describe('VERSION_CONFLICT', () => {
  it('re-reads the order, keeps the dialog open, and the next press carries the new version', async () => {
    const { view, order } = open(3);
    await openConfirmDialog();
    answers.push(CONFLICT);
    submit();
    await screen.findByText(/الطلب اتغيّر وانت شغّالة عليه/);
    await waitFor(() => expect(onRefreshOrder).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('dialog')).toBeTruthy(); // still open
    expect(confirmations()[0].body.expectedVersion).toBe(3);
    // The window re-read: the same order, one version on.
    view.rerender(<ConfirmationActions order={{ ...order, version: 4 }} ar isRtl onRefreshOrder={onRefreshOrder} />);
    answers.push(reply({ success: true }));
    submit();
    await waitFor(() => expect(confirmations()).toHaveLength(2));
    expect(confirmations()[1].body.expectedVersion).toBe(4);
  });

  it('one press writes ONE call line: the retry from the open dialog does not write it again', async () => {
    const { view, order } = open(3);
    await openConfirmDialog();
    answers.push(CONFLICT);
    submit();
    await screen.findByText(/الطلب اتغيّر وانت شغّالة عليه/);
    view.rerender(<ConfirmationActions order={{ ...order, version: 4 }} ar isRtl onRefreshOrder={onRefreshOrder} />);
    answers.push(CONFLICT);
    submit();
    await waitFor(() => expect(confirmations()).toHaveLength(2));
    answers.push(reply({ success: true }));
    submit();
    await waitFor(() => expect(confirmations()).toHaveLength(3));
    expect(attempts()).toHaveLength(1);
  });

  it('a NEW press after the dialog was closed is a new call line', async () => {
    open(3);
    await openConfirmDialog();
    answers.push(CONFLICT);
    submit();
    await screen.findByText(/الطلب اتغيّر وانت شغّالة عليه/);
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await openConfirmDialog();
    answers.push(reply({ success: true }));
    submit();
    await waitFor(() => expect(confirmations()).toHaveLength(2));
    expect(attempts()).toHaveLength(2);
  });
});

describe('a lost connection', () => {
  it('says «انقطع الاتصال — لم يُحفظ القرار», and does not leave an unhandled rejection', async () => {
    open();
    const dialog = await openConfirmDialog();
    answers.push(new Error('network'));
    submit();
    const inside = await within(dialog).findByTestId('dialog-feedback');
    expect(inside.textContent).toContain('انقطع الاتصال — لم يُحفظ القرار');
  });
});

describe('what is unchanged', () => {
  it('an accepted «تأكيد» closes the dialog and writes one line and one confirmation, as ever', async () => {
    open();
    await openConfirmDialog();
    answers.push(reply({ success: true }));
    submit();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(attempts()).toHaveLength(1);
    expect(confirmations()).toHaveLength(1);
    expect(onRefreshOrder).toHaveBeenCalled();
  });
});
