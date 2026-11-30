// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { templateLayout } from '@/lib/waybill-templates';
import { parseLayout } from '@/lib/waybill-layout';
import type { CanvasSpec, CanvasEvents } from './canvas';

/**
 * «صمّم بإيدك» — the dialog around the canvas. GrapesJS is stood in for here (it is proved in a browser); what this holds
 * is everything the dialog decides: a courier's part cannot be removed or hidden from any control, the canvas is handed
 * the renderer's markup for a made-up order, only the layout is sent, a fault stops the save, a narrow screen gets a
 * note, and the card's switches are said.
 */

const { apiJson, apiFetch, drawn, events, destroy } = vi.hoisted(() => ({
  apiJson: vi.fn(),
  apiFetch: vi.fn(),
  drawn: { last: null as unknown },
  events: { now: null as unknown },
  destroy: vi.fn(),
}));
vi.mock('@/lib/api-client', () => ({
  apiJson: (...a: unknown[]) => apiJson(...a),
  apiFetch: (...a: unknown[]) => apiFetch(...a),
  saidBy: async () => 'تعذّرت المعاينة',
}));
vi.mock('./canvas', () => ({
  mountCanvas: async (_el: HTMLElement, e: unknown) => {
    events.now = e;
    return { draw: (spec: unknown) => { drawn.last = spec; }, destroy };
  },
}));

import { WaybillEditor } from './WaybillEditor';

const spec = () => drawn.last as CanvasSpec;
const canvasEvents = () => events.now as CanvasEvents;
const STORE = { name: 'متجر', supportPhone: '0911111111' };
const serve = (layouts: Record<string, unknown> = { tall: null, wide: null }) =>
  apiJson.mockImplementation(async (_u: string, init?: RequestInit) =>
    init?.method === 'PUT'
      ? { layouts: { tall: JSON.parse(String(init.body)).layout, wide: null } }
      : { layouts, store: STORE, logos: { store: null, own: null } }
  );

const onClose = vi.fn();
const onSaved = vi.fn();
const open = async (over: Partial<React.ComponentProps<typeof WaybillEditor>> = {}) => {
  render(<WaybillEditor storeId="s1" hide={[]} logo="store" device={{ width: 100, height: 150 }} onClose={onClose} onSaved={onSaved} {...over} />);
  // The first draw measures a template with the renderer: slower than a second on a busy machine.
  await waitFor(() => expect(spec()?.boxes.length ?? 0).toBeGreaterThan(5), { timeout: 15_000 });
};
const parts = () => within(screen.getByRole('list', { name: 'قطع البوليصة' }));
const pick = (name: string) => fireEvent.click(parts().getByRole('button', { name: new RegExp(`${name}$`) }));
const chosen = () => within(screen.getByRole('group', { name: 'القطعة المختارة' }));
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const sent = () => JSON.parse(apiJson.mock.calls.filter((c) => c[1]?.method === 'PUT').at(-1)![1].body);
const boxOf = (type: string) => spec().boxes.find((b) => b.html.includes(`wbx-${type}`))!;

beforeEach(() => {
  vi.clearAllMocks();
  drawn.last = null;
  serve();
  apiFetch.mockImplementation(async () => new Response('<!DOCTYPE html><p>ورقة</p>', { status: 200 }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the canvas', () => {
  it('is handed every box with the renderer’s markup for a made-up order, the courier’s five locked', async () => {
    await open();
    expect(apiJson.mock.calls[0][0]).toBe('/api/geo/stores/s1/waybill/layout');
    expect(spec().boxes.filter((b) => b.locked)).toHaveLength(5);
    expect(boxOf('name').html).toContain('اسم الزبون');
    expect(boxOf('barcode').html).toContain('class="wb-bc"');
    expect(spec().css).toContain('.wb-custom > .wbx');
    expect(spec().boxes.every((b) => !b.bad)).toBe(true);
  });

  it('the made-up order can be the one with ten products', async () => {
    await open();
    fireEvent.click(screen.getByRole('radio', { name: 'عشر منتجات' }));
    await waitFor(() => expect(spec().boxes.map((b) => b.html).join('')).toContain('10 منتجات'));
  });

  it('a move it reports moves that part; over another, both are marked and the save stops', async () => {
    await open();
    const name = boxOf('name');
    const phones = boxOf('phones');
    canvasEvents().onMove(name.uid, { left: phones.left, top: phones.top, width: name.width, height: name.height });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/فوق بعض/));
    // The canvas is redrawn just after the screen says it.
    await waitFor(() => expect(boxOf('name').bad && boxOf('phones').bad).toBe(true));
    expect(button('حفظ التصميم').disabled).toBe(true);
  });

  it('a courier box dragged too small for its floor is named, and the save stops', async () => {
    await open();
    const barcode = boxOf('barcode');
    canvasEvents().onMove(barcode.uid, { left: barcode.left, top: barcode.top, width: barcode.width / 2, height: barcode.height });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/باركود شركة الشحن/));
    expect(button('حفظ التصميم').disabled).toBe(true);
  });
});

describe('NEGATIVE: a courier’s part from the dialog', () => {
  it.each(['اسم الزبون', 'أرقام الهاتف', 'العنوان', 'المبلغ عند الاستلام', 'باركود شركة الشحن'])('«%s»: no removing, no hiding, no Delete key', async (name) => {
    await open();
    pick(name);
    expect((chosen().getByRole('button', { name: 'شيل القطعة' }) as HTMLButtonElement).disabled).toBe(true);
    expect((chosen().getByRole('checkbox', { name: 'تنطبع' }) as HTMLInputElement).disabled).toBe(true);
    expect(chosen().getByText(/ثابتة: شركة الشحن/)).toBeTruthy();
    const count = spec().boxes.length;
    fireEvent.keyDown(parts().getByRole('button', { name: new RegExp(`${name}$`) }), { key: 'Delete' });
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/ما بتنحذف/));
    expect(spec().boxes).toHaveLength(count);
    expect([...screen.getByRole('combobox', { name: 'أضف قطعة' }).querySelectorAll('option')].map((o) => o.textContent)).not.toContain(name);
  });

  it('its type size stops at the floor', async () => {
    await open();
    pick('اسم الزبون');
    for (let i = 0; i < 20; i++) fireEvent.click(chosen().getByRole('button', { name: 'صغّر الخط' }));
    expect(chosen().getByTestId('type-size').textContent).toBe('13');
    expect((chosen().getByRole('button', { name: 'صغّر الخط' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('the optional parts', () => {
  it('are removed with Delete, added back, hidden — and the dialog says what will not print', async () => {
    await open();
    pick('اسم المتجر');
    fireEvent.keyDown(parts().getByRole('button', { name: 'اسم المتجر' }), { key: 'Delete' });
    await waitFor(() => expect(parts().queryByRole('button', { name: 'اسم المتجر' })).toBeNull());
    expect(screen.getByText(/مش بالتصميم، فما رح تنطبع/).textContent).toContain('اسم المتجر');
    fireEvent.change(screen.getByRole('combobox', { name: 'أضف قطعة' }), { target: { value: 'storeName' } });
    expect(parts().getByRole('button', { name: 'اسم المتجر' })).toBeTruthy();
    fireEvent.click(chosen().getByRole('checkbox', { name: 'تنطبع' }));
    await waitFor(() => expect(spec().boxes.map((b) => b.html).join('')).toContain('اسم المتجر — مخفية'));
  });

  it('a part the card switched off says so', async () => {
    await open({ hide: ['qr'] });
    pick('رمز QR لرقم الطلب');
    expect(chosen().getByText(/مطفية من «العناصر»/)).toBeTruthy();
    expect(spec().boxes.map((b) => b.html).join('')).toContain('رمز QR لرقم الطلب — مطفية');
  });

  it('a free text is typed here and drawn escaped', async () => {
    await open();
    pick('المنتجات والكميات');
    fireEvent.click(chosen().getByRole('button', { name: 'شيل القطعة' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'أضف قطعة' }), { target: { value: 'text' } });
    fireEvent.change(chosen().getByRole('textbox', { name: 'النص الحر' }), { target: { value: '<b>شكراً</b>' } });
    await waitFor(() => expect(spec().boxes.map((b) => b.html).join('')).toContain('&lt;b&gt;شكراً&lt;/b&gt;'));
    fireEvent.change(chosen().getByRole('textbox', { name: 'النص الحر' }), { target: { value: '' } });
    await waitFor(() => expect(button('حفظ التصميم').disabled).toBe(true));
  });
});

describe('saving, the template and the preview', () => {
  it('«حفظ التصميم» sends the layout and nothing else, then says to choose «تصميمي»', async () => {
    await open();
    fireEvent.click(button('حفظ التصميم'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(Object.keys(sent())).toEqual(['layout']);
    expect(parseLayout(sent().layout).ok).toBe(true);
    expect(JSON.stringify(sent())).not.toMatch(/uid|<|class/);
    expect(screen.getByRole('status').textContent).toMatch(/اختار «تصميمي»/);
    expect(screen.getByRole('radio', { name: 'الطولي (محفوظ)' })).toBeTruthy();
  });

  it('the server’s refusal is shown as it said it', async () => {
    await open();
    apiJson.mockRejectedValueOnce(new Error('«العنوان» ما بيوسع'));
    fireEvent.click(button('حفظ التصميم'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('«العنوان» ما بيوسع'));
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('the wide tab starts on the printer’s paper turned on its side', async () => {
    await open();
    fireEvent.click(screen.getByRole('radio', { name: 'العرضي' }));
    expect(screen.getByText('150×100 مم')).toBeTruthy();
    fireEvent.click(button('حفظ التصميم'));
    await waitFor(() => expect(sent().layout.paper).toEqual({ width: 150, height: 100 }));
  });

  it('a saved layout opens as it was saved, and «رجّع للقالب» puts the template back', async () => {
    const saved = templateLayout('b', { width: 100, height: 150 }, { ...STORE, logoUrl: null });
    serve({ tall: saved, wide: null });
    await open();
    expect(parts().queryByRole('button', { name: 'رقم الطلب' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'أ' }));
    fireEvent.click(button('رجّع للقالب'));
    await waitFor(() => expect(parts().getByRole('button', { name: 'رقم الطلب' })).toBeTruthy());
    expect(apiJson.mock.calls.filter((c) => c[1]?.method === 'PUT')).toHaveLength(0);
  });

  it('«معاينة» asks the print door’s renderer for the draft, and says why where it would not print', async () => {
    apiFetch.mockImplementation(async () => new Response('<p>ورقة</p>', { status: 200, headers: { 'X-Waybill-Note': encodeURIComponent('بينطبع الأساسي') } }));
    await open({ hide: ['note'] });
    fireEvent.click(button('معاينة'));
    await waitFor(() => expect(screen.getByTitle('معاينة تصميمي')).toBeTruthy());
    const body = JSON.parse(apiFetch.mock.calls[0][1].body);
    expect(body).toMatchObject({ design: 'custom', width: 100, height: 150, hide: ['note'], logo: 'store' });
    expect(parseLayout(body.layout).ok).toBe(true);
    expect(screen.getByTitle('معاينة تصميمي').getAttribute('sandbox')).toBe('allow-same-origin');
    expect(screen.getByText('بينطبع الأساسي')).toBeTruthy();
  });

  it('closing untouched closes at once; with unsaved moves it asks first, and «لا» keeps it open', async () => {
    const asked = vi.fn(() => false);
    vi.stubGlobal('confirm', asked);
    window.confirm = asked;
    await open();
    fireEvent.click(button('سكّر'));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(asked).not.toHaveBeenCalled();
    pick('العنوان');
    fireEvent.keyDown(parts().getByRole('button', { name: /العنوان$/ }), { key: 'ArrowDown' });
    fireEvent.click(button('سكّر'));
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('saving one orientation', () => {
  it('leaves the other one’s unsaved moves asked about on the way out', async () => {
    const asked = vi.fn(() => false);
    vi.stubGlobal('confirm', asked);
    window.confirm = asked;
    await open();
    fireEvent.click(screen.getByRole('radio', { name: 'العرضي' }));
    pick('العنوان');
    fireEvent.keyDown(parts().getByRole('button', { name: /العنوان$/ }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('radio', { name: 'الطولي' }));
    fireEvent.click(button('حفظ التصميم'));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    fireEvent.click(button('سكّر'));
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('a narrow screen', () => {
  it('gets a short note, no canvas and no request', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    window.matchMedia = globalThis.matchMedia;
    render(<WaybillEditor storeId="s1" hide={[]} logo="store" device={{ width: 100, height: 150 }} onClose={onClose} onSaved={onSaved} />);
    expect(screen.getByText(/المحرّر بيشتغل على الكمبيوتر/)).toBeTruthy();
    expect(screen.queryByTestId('waybill-canvas')).toBeNull();
    expect(apiJson).not.toHaveBeenCalled();
    // @ts-expect-error jsdom has none of its own
    delete window.matchMedia;
  });
});
