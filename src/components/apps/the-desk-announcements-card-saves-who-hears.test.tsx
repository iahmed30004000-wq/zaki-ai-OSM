// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

/**
 * «تسليم ومرتجع المكاتب: مين بيسمع؟» (F-20) — THE CARD ON «التطبيقات المثبتة».
 *
 * Three answers, the three of D-16, in the owner's words; «ما حدا» is the work as it is today. A press is a PUT of the one word and the
 * card then shows what the server answered. Whoever may only read it sees it, greyed, with who changes it; the answer that also tells
 * the ad platform is greyed for whoever lacks the tracking key.
 */

const { api, keys, toast } = vi.hoisted(() => ({ api: vi.fn(), keys: new Set<string>(), toast: { done: vi.fn(), failed: vi.fn() } }));
vi.mock('@/lib/api-client', () => ({ apiJson: (...a: unknown[]) => api(...a) }));
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }));
vi.mock('@/hooks/useCan', () => ({ useCan: (k: string) => keys.has(k) }));

import { DeskAnnouncementsCard } from './DeskAnnouncementsCard';

const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  keys.clear();
  keys.add('apps.manage');
  keys.add('settings.tracking');
  api.mockResolvedValue({ mode: 'OFF' });
});
afterEach(cleanup);

describe('the card', () => {
  it('renders its question, the three answers in Arabic, and «ما حدا» chosen by default — with no English word', async () => {
    render(<DeskAnnouncementsCard />);
    expect(await screen.findByText('تسليم ومرتجع المكاتب: مين بيسمع؟')).toBeTruthy();
    for (const word of ['ما حدا', 'التطبيقات بس', 'التطبيقات ومنصة الإعلانات']) expect(radio(word)).toBeTruthy();
    expect(radio('ما حدا').getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).toContain('«ما حدا» = الشغل زي ما هو اليوم.');
    expect(/[A-Za-z]/.test(document.body.textContent ?? ''), document.body.textContent ?? '').toBe(false);
  });

  it('a press saves the one word, and the card shows what the server answered', async () => {
    render(<DeskAnnouncementsCard />);
    await screen.findByText('تسليم ومرتجع المكاتب: مين بيسمع؟');
    api.mockResolvedValueOnce({ mode: 'APPS_AND_CONVERSIONS' });
    fireEvent.click(radio('التطبيقات ومنصة الإعلانات'));
    await waitFor(() => expect(radio('التطبيقات ومنصة الإعلانات').getAttribute('aria-checked')).toBe('true'));
    const [url, init] = api.mock.calls.at(-1)!;
    expect(url).toBe('/api/settings/desk-announcements');
    expect(init).toMatchObject({ method: 'PUT', body: JSON.stringify({ mode: 'APPS_AND_CONVERSIONS' }) });
    // A short confirmation, in the owner's words, through the shell's own toast.
    await waitFor(() => expect(toast.done).toHaveBeenCalledWith('انحفظ: التطبيقات ومنصة الإعلانات'));
  });

  it('while it reads, a placeholder of fixed height holds its place — the list under it does not jump', async () => {
    let answer: (v: unknown) => void = () => undefined;
    api.mockReturnValueOnce(new Promise((r) => (answer = r)));
    const { container } = render(<DeskAnnouncementsCard />);
    const holder = container.querySelector('[aria-busy="true"]');
    expect(holder).toBeTruthy();
    expect(holder!.className).toMatch(/min-h-\[/);
    answer({ mode: 'OFF' });
    await screen.findByText('تسليم ومرتجع المكاتب: مين بيسمع؟');
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('whoever may only read it: drawn, greyed, and it says who changes it', async () => {
    keys.clear();
    render(<DeskAnnouncementsCard />);
    await screen.findByText('تسليم ومرتجع المكاتب: مين بيسمع؟');
    expect(radio('التطبيقات بس').disabled).toBe(true);
    expect(screen.getByText('بيغيّره بس صاحب صلاحية «تثبيت وتسجيل التطبيقات».')).toBeTruthy();
    fireEvent.click(radio('التطبيقات بس'));
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('without the tracking key, the answer that tells the ad platform is greyed; the apps-only one is not', async () => {
    keys.delete('settings.tracking');
    render(<DeskAnnouncementsCard />);
    await screen.findByText('تسليم ومرتجع المكاتب: مين بيسمع؟');
    expect(radio('التطبيقات ومنصة الإعلانات').disabled).toBe(true);
    expect(radio('التطبيقات بس').disabled).toBe(false);
  });

  it('a read that fails says so in one Arabic line, under the question — never an empty hole, never a guessed answer', async () => {
    api.mockRejectedValue(new Error('down'));
    render(<DeskAnnouncementsCard />);
    expect((await screen.findByRole('alert')).textContent).toBe('ما قدرنا نقرا هالخيار هلّق — حدّث الصفحة بعد شوي.');
    expect(screen.getByText('تسليم ومرتجع المكاتب: مين بيسمع؟')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('the line under the answers is in the note size, never the banned «text-xs»', async () => {
    keys.clear();
    render(<DeskAnnouncementsCard />);
    const line = await screen.findByText('بيغيّره بس صاحب صلاحية «تثبيت وتسجيل التطبيقات».');
    expect(line.className).toContain('text-note');
    expect(line.className).not.toContain('text-xs');
  });
});
