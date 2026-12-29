// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { ErpLinkCard } from './ErpLinkCard';

/**
 * «جهّز العدّاد» ON THE CARD (STK-48): «مراقبة» is shut with its reason until the country was prepared; «افحص العدّاد» reads the preview and shows it in sentences;
 * «جهّز العدّاد» is shut while something must be solved, otherwise it asks ONCE and sends `{ countryId }`; a refusal is said with its problems; success opens «مراقبة».
 */
const REASON = 'ما بتنفتح قبل ما تضغط «جهّز العدّاد» لهالبلد وينجح: بلا الأرقام الأولى كل أرقام المراقبة بتطلع غلط من أول طلب.';
const country = (over: Record<string, unknown> = {}) => ({
  id: 'k1', name: 'سوريا', mode: 'OFF', onAllowed: false, onReason: 'ما بينفتح قبل ما يخلص الجرد الافتتاحي لمخازن هالبلد ويتعتمد.',
  shadowAllowed: false, shadowReason: REASON, prepared: null, ...over,
});
const VIEW = { link: true, countries: [country()] };
const READY = { canPrepare: true, blockedBecause: null, problems: [], notes: ['وحدات بالطريق بين مخزنين — ما انحسبت (بتنحسب بوصولها) (4 وحدة).'], summary: ['حساب الرفوف: 3 صف عدّاد · متاح 20 · محجوز 2 · مشحون 1.', 'رح ينكتب 3 صف جديد.'] };
const BLOCKED = { canPrepare: false, blockedBecause: 'في شغلات لازم تنحل أول (مكتوبة تحت).', problems: ['المتجر لسا مش موزّع على المخازن: «متجر حلب». من «أرصدة المخزون» اضغط «وزّع الرصيد على المخازن» لهالمتاجر.'], notes: [], summary: ['ما في بضاعة'] };

let preview: unknown = READY;
let postAnswer: { status: number; body: unknown } = { status: 200, body: {} };
let posts: unknown[] = [];

beforeEach(() => {
  preview = READY;
  posts = [];
  postAnswer = {
    status: 200,
    body: { result: { already: false, message: 'تمّ: انكتب 3 صف عدّاد.' }, view: { link: true, countries: [country({ shadowAllowed: true, shadowReason: null, prepared: { at: '2026-12-29T10:00:00.000Z', by: 'المالك' } })] } },
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/settings/erp-link/counter-prep')) {
      if (init?.method === 'POST') {
        posts.push(JSON.parse(String(init.body)));
        return { ok: postAnswer.status < 300, status: postAnswer.status, json: async () => postAnswer.body };
      }
      return { ok: true, status: 200, json: async () => preview };
    }
    return { ok: true, status: 200, json: async () => VIEW };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('«جهّز العدّاد» on the card', () => {
  it('«مراقبة» is greyed with its reason until the country was prepared', async () => {
    render(<ErpLinkCard />);
    await screen.findByText('سوريا');
    const shadow = screen.getByRole('button', { name: 'مراقبة' }) as HTMLButtonElement;
    expect(shadow.disabled).toBe(true);
    expect(screen.getByText(/«مراقبة» ما بتنفتح قبل ما تضغط «جهّز العدّاد»/)).toBeTruthy();
    expect(screen.getByText(/العدّاد لسا ما تجهّز/)).toBeTruthy();
  });

  it('«افحص العدّاد» shows the sentences; with something to solve «جهّز العدّاد» is shut and nothing is sent', async () => {
    preview = BLOCKED;
    render(<ErpLinkCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'افحص العدّاد' }));
    await screen.findByText(/«متجر حلب»/);
    expect(screen.getByText(/«جهّز العدّاد» مقفول/)).toBeTruthy();
    const press = screen.getByRole('button', { name: 'جهّز العدّاد' }) as HTMLButtonElement;
    expect(press.disabled).toBe(true);
    fireEvent.click(press);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(posts).toEqual([]);
  });

  it('a ready country: asks once, «تراجع» sends nothing, «أكّد التجهيز» sends {countryId}; success says so and opens «مراقبة»', async () => {
    render(<ErpLinkCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'افحص العدّاد' }));
    await screen.findByText('رح ينكتب 3 صف جديد.');
    expect(screen.getByText(/وحدات بالطريق/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'جهّز العدّاد' }));
    const ask = await screen.findByRole('alertdialog');
    expect(ask.textContent).toContain('ما بيغيّر أي طلب ولا مخزون ولا سعر');
    fireEvent.click(within(ask).getByRole('button', { name: 'تراجع' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(posts).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'جهّز العدّاد' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أكّد التجهيز' }));
    await waitFor(() => expect(posts).toEqual([{ countryId: 'k1' }]));
    await screen.findByText('تمّ: انكتب 3 صف عدّاد.');
    await waitFor(() => expect((screen.getByRole('button', { name: 'مراقبة' }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByText(/العدّاد جاهز من 2026\/12\/29/)).toBeTruthy();
  });

  it('a refusal is said with its problems, and «مراقبة» stays shut', async () => {
    postAnswer = { status: 409, body: { error: 'بعد الكتابة العدّاد ما طابق الرفوف (1 فرق)، فرجّعنا كل شي وما انكتب شي.', code: 'COUNTERS_DIFFER', problems: ['فرق: «كريم» بـ«مخزن الشام»'] } };
    render(<ErpLinkCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'افحص العدّاد' }));
    fireEvent.click(await screen.findByRole('button', { name: 'جهّز العدّاد' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أكّد التجهيز' }));
    await screen.findByText(/ما طابق الرفوف/);
    expect(screen.getByText('فرق: «كريم» بـ«مخزن الشام»')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'مراقبة' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('the new buttons are 44px everywhere (size lg)', async () => {
    render(<ErpLinkCard />);
    const look = await screen.findByRole('button', { name: 'افحص العدّاد' });
    expect(look.className).toContain('h-11');
    expect(look.className).not.toContain('md:h-8');
  });
});
