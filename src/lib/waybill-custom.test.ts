import { describe, expect, it } from 'vitest';
import { FLOOR_PT, fitFor, legacyScale, needOf, renderLabelSheet, type DesignShow, type LabelView, type SheetSize } from './label-sheet';
import { LABEL_CSS } from './label-sheet';
import { todaysBarcode } from './label-ink';
import { LABEL_SIZES } from './labels';
import {
  CUSTOM_CSS, MIN_QR_MM, REFERENCE_ORDERS, barcodeFloor, barcodeMinBox, boxOf, customOrder, drawLayout, innerOf, layoutProblems, pickLayout,
} from './waybill-custom';
import { CUSTOM_SAMPLES } from './waybill-design-samples';
import { NOT_MEASURED_AR } from './waybill-fit';
import { parseLayout, type BlockType, type LayoutBlock, type WaybillLayout } from './waybill-layout';
import { TEMPLATES, designPaper, templateLayout } from './waybill-templates';

/**
 * «تصميمي» ON PAPER. Measured off the page, not looked for: the bars' height and the width of their box, the point size
 * of each of the courier's parts, on every paper a layout is drawn on — and what happens when a box cannot hold what it
 * must: the part is named, the order prints «أ», the paper prints «التصميم الأساسي». Nothing is ever cut.
 */

const PT_MM = 25.4 / 72;
const ROUNDING_PT = 0.02;
const store = { name: 'متجر العناية الطبيعية', logoUrl: '/api/media/companies/c1/products/s1/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.webp', supportPhone: '0911111111' };

const TALL: SheetSize[] = [{ width: 100, height: 150 }, { width: 100, height: 100 }, { width: 105, height: 148 }, { width: 210, height: 297 }, { width: 80, height: 120 }];
const WIDE: SheetSize[] = [{ width: 150, height: 100 }, { width: 210, height: 148 }, { width: 148, height: 105 }, { width: 297, height: 210 }];
const PAPERS = [...TALL, ...WIDE];

const lines = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `صنف رقم ${i + 1} للتجربة`, qty: 1, shape: 'jar' as const, ...(i === 0 ? { main: true } : {}) }));
const view = (over: Partial<LabelView> = {}, n = 1, offer: string | null = 'قطعتين + قطعة هدية'): LabelView => ({
  orderId: '00000000-0000-4000-8000-000000000001',
  courier: 'شركة التوصيل',
  ref: 'ORD-2026-0001',
  courierCode: '7446100000001',
  name: 'أم محمد',
  phones: ['0900000000', '0900000001'],
  place: 'دمشق — المزة، شارع تجريبي، بناء 1',
  items: lines(n).map((l) => ({ name: l.name, qty: l.qty })),
  note: 'الاتصال قبل الوصول',
  cod: '25.00 USD',
  qrSvg: '<svg viewBox="0 0 29 29"></svg>',
  parcel: { lines: lines(n), offer },
  ...over,
});

const mm = (html: string, re: RegExp) => {
  const m = re.exec(html);
  expect(m, String(re)).not.toBeNull();
  return Number(m![1]);
};
function measured(main: string) {
  const place = /class="wb-place" style="font-size:([\d.]+)mm"><b>[^<]*<\/b>(?:<span style="font-size:([\d.]+)mm">)?/.exec(main)!;
  return {
    bar: mm(main, /<figure class="wb-bc"><svg [^>]*height="([\d.]+)mm"/),
    barBox: mm(main, /<div class="wbx wbx-barcode[^"]*" style="[^"]*width:([\d.]+)mm/),
    name: mm(main, /class="wb-name" dir="auto" style="font-size:([\d.]+)mm"/) / PT_MM,
    phones: mm(main, /class="wb-phones" dir="ltr" style="font-size:([\d.]+)mm"/) / PT_MM,
    address: Math.min(Number(place[1]), Number(place[2] ?? place[1])) / PT_MM,
    amount: mm(main, /<div class="wb-cod [^>]*>(?:(?!<\/div>)[\s\S])*?<strong[^>]*style="font-size:([\d.]+)mm"/) / PT_MM,
  };
}

describe('today’s barcode, the floor', () => {
  it('is the current waybill’s own: its bars’ height on every paper, and its box beside the QR', () => {
    for (const size of PAPERS) {
      const fit = fitFor(size);
      const today = todaysBarcode(size);
      expect(today.bar, `${size.width}×${size.height}`).toBe(fit.bar);
      // The label's width less its padding, its edge, the QR and the 2.5 mm gap at the codes' scale.
      expect(today.width).toBeCloseTo(size.width - 2 * fit.pad - 2 * (25.4 / 96) - fit.qr - 2.5 * fit.codes, 5);
    }
    // The stylesheet the two numbers come from: a change there must change the floor.
    expect(LABEL_CSS).toContain('gap: calc(2.5mm * var(--c))');
    expect(todaysBarcode({ width: 100, height: 150 }).width).toBeCloseTo(67.97, 1);
  });
});

describe.each(TEMPLATES)('template «%s», on every paper', (name) => {
  it.each(PAPERS)('$width×$height: a layout the schema takes, holding the courier’s parts and the reference orders', (size) => {
    const layout = templateLayout(name, size, store);
    const read = parseLayout(layout);
    expect(read.ok ? 'ok' : read.errorAr).toBe('ok');
    expect(layoutProblems(layout, size, store).filter((t) => t !== 'note' && t !== 'qr')).toEqual([]);
    expect(layoutProblems(layout, size, store)).toEqual([]);
  });

  it.each(PAPERS)('$width×$height: bars never smaller than today’s, courier type never under its floor, nothing cut', (size) => {
    const layout = templateLayout(name, size, store);
    const heavy = view(
      { name: 'نور الهدى عبد الكريم الحلبي', phones: ['0900 000 000', '+963900000001'], cod: '1,250,000.00 SYP', place: 'ريف دمشق — صحنايا، الشارع العام، مقابل الصيدلية، آخر-العنوان' },
      10
    );
    for (const label of [view(), heavy]) {
      const drawn = customOrder(layout, label, size, store);
      expect(drawn).not.toBeNull();
      const got = measured(drawn!.main);
      const k = Math.max(1, legacyScale(size));
      expect(got.bar).toBeGreaterThanOrEqual(fitFor(size, needOf(label, store)).bar);
      expect(got.bar).toBeGreaterThanOrEqual(barcodeFloor(size).bar);
      expect(got.barBox - 1.6).toBeGreaterThanOrEqual(todaysBarcode(size).width - 0.06);
      expect(got.name).toBeGreaterThanOrEqual(FLOOR_PT.name * k - ROUNDING_PT);
      expect(got.phones).toBeGreaterThanOrEqual(FLOOR_PT.phones * k - ROUNDING_PT);
      expect(got.address).toBeGreaterThanOrEqual(FLOOR_PT.body * k - ROUNDING_PT);
      expect(got.amount).toBeGreaterThanOrEqual((FLOOR_PT.codAmount + 1) * k - ROUNDING_PT);
      const paper = [drawn!.main, ...drawn!.more].join('');
      for (const text of [label.name, ...label.phones, label.cod.split(' ')[0], 'SYP' === label.cod.split(' ')[1] ? 'SYP' : 'USD']) expect(paper).toContain(text);
      expect(paper).toContain(label.place.split(' — ')[1]);
      for (const l of label.parcel!.lines) expect(paper).toContain(l.name);
    }
  });
});

const SIZE = { width: 100, height: 150 };
const base = () => templateLayout('a', SIZE, store);
const resize = (type: BlockType, patch: Partial<LayoutBlock>, layout = base()): WaybillLayout => ({
  ...layout,
  blocks: layout.blocks.map((b) => (b.type === type ? { ...b, ...patch } : b)),
});

describe('NEGATIVE: a box that cannot hold a courier’s part at the floor', () => {
  it.each([
    ['name', { h: 20 }],
    ['phones', { h: 20 }],
    ['address', { h: 20 }],
    ['cod', { h: 30 }],
    ['cod', { w: 150 }],
    ['barcode', { h: 80 }],
    ['barcode', { x: 0, w: 600 }],
  ] as const)('«%s» %o is named, the order is not drawn, and the paper prints «التصميم الأساسي»', (type, patch) => {
    const layout = resize(type, patch);
    expect(layoutProblems(layout, SIZE, store)).toContain(type);
    expect(customOrder(layout, view(), SIZE, store)).toBeNull();
    const pick = pickLayout({ tall: layout }, SIZE, store);
    expect(pick).toHaveProperty('why.code', 'LAYOUT_TOO_SMALL');
  });

  it('a barcode box a millimetre narrower than today’s symbol and its frame is refused; at that width it is drawn', () => {
    const inner = innerOf(SIZE);
    const min = barcodeMinBox(SIZE);
    const units = (v: number) => Math.ceil((v / inner.w) * 1000);
    const at = (w: number) => layoutProblems(resize('barcode', { x: 1000 - w, w }, { ...base(), blocks: base().blocks.filter((b) => b.type !== 'qr') }), SIZE, store);
    expect(at(units(min.width))).toEqual([]);
    expect(at(units(min.width - 1))).toEqual(['barcode']);
  });

  it('a barcode box too short for today’s bars and their number is refused', () => {
    const inner = innerOf(SIZE);
    const h = Math.floor(((barcodeMinBox(SIZE).height - 1) / inner.h) * 1000);
    expect(layoutProblems(resize('barcode', { y: 1000 - h, h }), SIZE, store)).toContain('barcode');
  });

  it('a QR box under the smallest a phone reads is named', () => {
    const inner = innerOf(SIZE);
    const layout = resize('qr', { w: Math.floor(((MIN_QR_MM - 1) / inner.w) * 1000) });
    expect(layoutProblems(layout, SIZE, store)).toContain('qr');
  });

  it('a layout drawn for one paper may not hold on a smaller one: it says so there and prints where it holds', () => {
    const layout = base();
    expect(pickLayout({ tall: layout }, SIZE, store)).toEqual({ layout });
    const small = pickLayout({ tall: layout }, { width: 70, height: 70 }, store);
    expect(small).toHaveProperty('why.code', 'LAYOUT_TOO_SMALL');
    expect('why' in small && small.why.errorAr).toMatch(/التصميم الأساسي/);
  });

  it('no layout of the paper’s orientation, and a sticker under 70 mm: the basic one, each said', () => {
    expect(pickLayout({ tall: base() }, { width: 150, height: 100 }, store)).toHaveProperty('why.code', 'NO_LAYOUT');
    expect(pickLayout(undefined, SIZE, store)).toHaveProperty('why.code', 'NO_LAYOUT');
    for (const size of [{ width: 69, height: 150 }, { width: 100, height: 60 }]) {
      expect(pickLayout({ tall: base(), wide: base() }, size, store)).toHaveProperty('why.code', 'TINY_PAPER');
    }
  });
});

/** What the server's page prints as it stands, and what waits beside it for the browser to measure. */
const pagesOf = (html: string) => html.slice(html.indexOf('<div data-wbx '), html.indexOf('<template'));
const triesOf = (html: string) => [...html.matchAll(/<template data-wbx-try="(\d+)">([\s\S]*?)<\/template>/g)].map((m) => ({ slot: m[1], html: m[2] }));
const designsOf = (html: string) => [...html.matchAll(/class="(label wb[^"]*)" data-order="([^"]+)"/g)].map((m) => [m[1].split(' ')[2], m[2]]);

describe('long words', () => {
  const place = `دمشق — ${'شارع طويل جداً مقابل الصيدلية '.repeat(5)}آخر-العنوان`;

  it('a long address steps down to its floor and wraps — whole, never under 9 pt', () => {
    const layout = base();
    const short = measured(drawLayout(layout, view(), SIZE, store).main).address;
    const long = drawLayout(layout, view({ place: 'دمشق — شارع طويل مقابل الصيدلية خلف المدرسة بناء رقم 12 الطابق الرابع' }), SIZE, store);
    expect(long.tight).toEqual([]);
    expect(measured(long.main).address).toBeLessThanOrEqual(short);
    expect(measured(long.main).address).toBeGreaterThanOrEqual(9 - ROUNDING_PT);
  });

  it('a reference with replacement patterns in it is printed as typed (RV2740): `$&` and `$\'` are text, never a pattern', () => {
    const layout = base();
    const ref = "A$&B$'C";
    const html = renderLabelSheet([view({ orderId: 'two', ref, place })], SIZE, { store, mode: 'print', token: 't', stampUrl: '/x', custom: layout });
    expect(pagesOf(html)).toContain('data-wbx-slot="0" data-wbx-ref="A$&amp;B$&#39;C"');
    expect(pagesOf(html).match(/<section /g)?.length).toBe(1);
  });

  it('one no box can hold at the floor is never offered to the browser: it stays «أ», whole — the others are offered', () => {
    const layout = base();
    expect(customOrder(layout, view({ place }), SIZE, store)).toBeNull();
    const html = renderLabelSheet([view(), view({ orderId: 'two', ref: 'ORD-LONG', place })], SIZE, { store, mode: 'print', token: 't', stampUrl: '/x', custom: layout });
    expect(designsOf(pagesOf(html))).toEqual([['wb-a', view().orderId], ['wb-a', 'two']]);
    expect(triesOf(html).map((t) => [t.slot, designsOf(t.html)])).toEqual([['0', [['wb-custom', view().orderId]]]]);
    expect(pagesOf(html)).toContain('آخر-العنوان');
    expect(pagesOf(html)).toContain('data-wbx-slot="1" data-wbx-ref="ORD-LONG"');
    expect(html).toContain(`<div class="outside" data-wbx-note>${NOT_MEASURED_AR}</div>`);
    // Said on screen only.
    expect(html).toContain('.bar, .skipped, .outside { display: none; }');
  });
});

describe('ten products and a note that do not fit their boxes', () => {
  const layout = resize('items', { h: 90 });
  const label = view({}, 10);

  it('move to the contents labels, every line, «ورقة 2 من 2», with no order id there', () => {
    const drawn = customOrder(layout, label, SIZE, store)!;
    expect(drawn.more.length).toBeGreaterThanOrEqual(1);
    expect(drawn.more[0]).toContain(`ورقة 2 من ${drawn.more.length + 1}`);
    expect(drawn.more.join('')).not.toContain('data-order');
    for (const l of label.parcel!.lines) expect(drawn.more.join('')).toContain(l.name);
    expect(drawn.main).toContain('10 مرطبانات');
    // The ticket stands beside its product on the contents label, as the ready designs put it.
    expect(drawn.more.join('')).toContain('wb-ticket');
  });

  it('the page reports each order once, however many labels it takes', () => {
    const html = renderLabelSheet([label], SIZE, { store, mode: 'print', token: 't', stampUrl: '/x', custom: layout });
    expect([...pagesOf(html).matchAll(/data-order="/g)]).toHaveLength(1);
    const [offered] = triesOf(html);
    expect([...offered.html.matchAll(/data-order="/g)]).toHaveLength(1);
    expect(offered.html).toContain('ورقة 2 من 2');
  });

  it('a note that does not fit its box moves whole, and its box says where it went', () => {
    const note = `${'ملاحظة طويلة من الزبون '.repeat(20)}آخر-الملاحظة`;
    const drawn = customOrder(base(), view({ note }), SIZE, store)!;
    expect(drawn.main).not.toContain('آخر-الملاحظة');
    expect(drawn.main).toContain('ملاحظة الزبون بالورقة الثانية');
    expect(drawn.more.join('')).toContain('آخر-الملاحظة');
  });

  it('an items box too small even for the line that says where the list is: the order prints «أ» — never a lost product', () => {
    expect(customOrder(resize('items', { w: 60, h: 6 }), label, SIZE, store)).toBeNull();
  });
});

describe('the card’s switches keep their meaning', () => {
  const off: DesignShow = { storeName: false, courierName: false, ref: false, items: false, note: false, qr: false, supportPhone: false, offer: false };

  it('everything switched off leaves the courier’s parts and the store’s logo', () => {
    const drawn = customOrder(base(), view({}, 10), SIZE, store, off)!;
    for (const gone of ['wb-brand', 'wb-pill', 'wb-ref', 'wb-support', 'wb-note', 'wb-qr', 'wb-ticket', 'wb-row', 'صنف رقم', '0911111111']) {
      expect(drawn.main).not.toContain(gone);
    }
    expect(drawn.more).toEqual([]);
    expect(drawn.main).toContain('wb-bc');
    expect(drawn.main).toContain('wb-logo');
    expect(drawn.main).toContain('أم محمد');
  });

  it.each([
    ['storeName', 'wb-brand'],
    ['courierName', 'wb-pill'],
    ['qr', 'wb-qr'],
    ['supportPhone', 'wb-support'],
    ['note', 'wb-note'],
    ['offer', 'wb-ticket'],
  ] as const)('«%s» off takes only its part', (key, mark) => {
    expect(customOrder(base(), view(), SIZE, store)!.main).toContain(mark);
    const main = customOrder(base(), view(), SIZE, store, { ...off, storeName: true, courierName: true, ref: true, items: true, note: true, qr: true, supportPhone: true, offer: true, [key]: false })!.main;
    expect(main).not.toContain(mark);
    expect(main).toContain('wb-bc');
  });

  it('no logo is no picture', () => {
    expect(customOrder(base(), view(), SIZE, { ...store, logoUrl: null })!.main).not.toContain('<img');
  });

  it('our reference stands under the QR when no box carries it, and not twice', () => {
    const without = { ...base(), blocks: base().blocks.filter((b) => b.type !== 'ref') };
    expect(customOrder(without, view(), SIZE, store)!.main).toMatch(/<figure class="wb-qr"[\s\S]*?<figcaption[^>]*>ORD-2026-0001<\/figcaption>/);
    expect(customOrder(base(), view(), SIZE, store)!.main).not.toMatch(/<figure class="wb-qr"[^>]*><svg[^>]*><\/svg><figcaption/);
  });
});

describe('the offer ticket', () => {
  it('stands in its own box; with several products it names the one it belongs to', () => {
    expect(customOrder(base(), view(), SIZE, store)!.main).toMatch(/wbx-offer[^>]*><div class="wb-ticket"[\s\S]*?<span>قطعتين \+ قطعة هدية<\/span>/);
    const several = customOrder(base(), view({}, 2), SIZE, store)!.main;
    expect(several).toContain('قطعتين + قطعة هدية — صنف رقم 1 للتجربة');
    expect([...several.matchAll(/class="wb-ticket"/g)]).toHaveLength(1);
  });

  it('a box too small for it puts it beside the product, never nowhere', () => {
    const main = customOrder(resize('offer', { w: 60 }), view(), SIZE, store)!.main;
    expect(main).not.toMatch(/wbx-offer[^>]*><div class="wb-ticket"/);
    expect(main).toMatch(/wbx-items[\s\S]*wb-ticket/);
  });

  it('a layout with no ticket box prints none', () => {
    const without = { ...base(), blocks: base().blocks.filter((b) => b.type !== 'offer') };
    expect(customOrder(without, view(), SIZE, store)!.main).not.toContain('wb-ticket');
  });
});

describe('what is typed is printed as text', () => {
  const evil = '"><img src=x onerror=alert(1)><script>alert(2)</script>';

  it('a free text, a name, an address, a note and a product are escaped', () => {
    const layout: WaybillLayout = {
      ...base(),
      blocks: [...base().blocks.filter((b) => b.type !== 'supportPhone'), { ...base().blocks.find((b) => b.type === 'supportPhone')!, type: 'text', text: evil.slice(0, 60) }],
    };
    const label = view({ name: evil, place: `${evil} — ${evil}`, note: evil, courier: evil, parcel: { lines: [{ name: evil, qty: 1, shape: 'jar', main: true }], offer: evil } });
    const html = renderLabelSheet([label], SIZE, { store: { ...store, name: evil }, mode: 'print', token: 't', stampUrl: '/x', custom: layout, notice: evil });
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;img src=x');
  });
});

describe('the page', () => {
  it('draws every box where the layout says, on the ready designs’ stylesheet and its own — black on white, nobody else asked', () => {
    const layout = base();
    const drawn = drawLayout(layout, view(), SIZE, store);
    const inner = innerOf(SIZE);
    const name = layout.blocks.find((b) => b.type === 'name')!;
    const box = boxOf(name, inner);
    expect(drawn.main).toContain(`style="left:${Math.round((inner.x + box.x) * 100) / 100}mm;top:${Math.round((inner.y + box.y) * 100) / 100}mm;width:${box.w}mm;height:${box.h}mm"`);
    const html = renderLabelSheet([view()], SIZE, { store, mode: 'print', token: 't', stampUrl: '/x', custom: layout });
    expect(html).toContain(CUSTOM_CSS);
    expect(CUSTOM_CSS).not.toMatch(/#(?!000\b)[0-9a-fA-F]{3,6}|rgb|opacity|url\(|@import/);
    expect(html).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });

  it('with no layout the page is untouched by any of this', () => {
    const html = renderLabelSheet([view()], SIZE, { store, mode: 'print', token: 't', stampUrl: '/x', design: 'a' });
    expect(html).not.toContain('wbx');
  });

  it('every reference order is made up', () => {
    for (const o of REFERENCE_ORDERS) expect(o.orderId).toMatch(/^reference-/);
  });
});

describe('where a design of an orientation is drawn', () => {
  it('on the printer’s paper turned to it, else the usual thermal label', () => {
    expect(designPaper('tall', { width: 100, height: 150 })).toEqual({ width: 100, height: 150 });
    expect(designPaper('wide', { width: 100, height: 150 })).toEqual({ width: 150, height: 100 });
    expect(designPaper('tall', { width: 210, height: 148 })).toEqual({ width: 148, height: 210 });
    expect(designPaper('tall', { width: 100, height: 100 })).toEqual({ width: 100, height: 100 });
    expect(designPaper('wide', { width: 100, height: 100 })).toEqual({ width: 150, height: 100 });
    expect(designPaper('tall', { width: 60, height: 40 })).toEqual({ width: 100, height: 150 });
    // Barely over 70 mm: the templates cannot hold the courier's parts there, so the design starts on the usual label.
    expect(designPaper('tall', { width: 70, height: 70 })).toEqual({ width: 100, height: 150 });
  });

  it('from 80 mm up, every template holds on the paper the editor starts it on', () => {
    for (const [width, height] of [[80, 80], [80, 100], [80, 120], [100, 80], [120, 80], [200, 300], [300, 200]]) {
      const paper = { width, height };
      for (const name of TEMPLATES) expect(layoutProblems(templateLayout(name, paper, store), paper, store), `${width}x${height} ${name}`).toEqual([]);
    }
  });

  it('a template shows every made-up order of the preview whole, on every label size, turned either way', () => {
    for (const s of LABEL_SIZES) {
      for (const orient of ['tall', 'wide'] as const) {
        const size = designPaper(orient, s);
        for (const name of TEMPLATES) {
          const layout = templateLayout(name, size, store);
          for (const sample of CUSTOM_SAMPLES) {
            expect(drawLayout(layout, { ...sample, qrSvg: '<svg></svg>' }, size, store).tight, `${s.key} ${orient} ${name} ${sample.orderId}`).toEqual([]);
          }
        }
      }
    }
  });

  it('every label size of the picker takes a template of its own orientation', () => {
    for (const s of LABEL_SIZES) {
      const size = { width: s.width, height: s.height };
      for (const name of TEMPLATES) expect(layoutProblems(templateLayout(name, size, store), size, store), `${s.key} ${name}`).toEqual([]);
    }
  });
});
