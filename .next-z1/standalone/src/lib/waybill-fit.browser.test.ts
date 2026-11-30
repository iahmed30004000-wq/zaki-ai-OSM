import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { renderLabelSheet, type LabelView, type SheetOptions, type SheetSize } from './label-sheet';
import { NOT_MEASURED_AR, WAYBILL_FIT_JS } from './waybill-fit';
import { parseLayout, type WaybillLayout } from './waybill-layout';
import { templateLayout, type TemplateName } from './waybill-templates';

/**
 * «تصميمي» IN A REAL BROWSER, ON ITS REAL FONTS. A server's count of a text's width was a fifth short for a name of wide
 * letters and less than half for an emoji, and the words were printed over the phones, the offer and the barcode's frame.
 * Here the page the print door builds is opened in a headless browser, and what each box draws is looked for in PIXELS:
 * with every other box hidden, no ink of this one lies outside it. Nothing here asks the application's own count.
 *
 * It uses a Chrome or Edge already on the machine, over its DevTools socket — no package. The CI runner has one; a machine
 * with none skips these, except in CI where a missing browser is a failure.
 */

const CANDIDATES = [
  process.env.WAYBILL_BROWSER,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const BROWSER = CANDIDATES.find((p): p is string => Boolean(p) && existsSync(p!));
const SLOW = 240_000;

let proc: ChildProcess | null = null;
let socket: WebSocket | null = null;
let dir = '';
let sent = 0;
const waiting = new Map<number, { done: (v: never) => void; fail: (e: Error) => void }>();
const thrown: string[] = [];

function send<T = Record<string, never>>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const id = ++sent;
  return new Promise<T>((done, fail) => {
    waiting.set(id, { done: done as (v: never) => void, fail });
    socket!.send(JSON.stringify({ id, method, params }));
  });
}

async function run<T>(expression: string): Promise<T> {
  const r = await send<{ result: { value: T }; exceptionDetails?: { text: string; exception?: { description?: string } } }>('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}

async function start() {
  dir = mkdtempSync(join(tmpdir(), 'waybill-fit-'));
  proc = spawn(
    BROWSER!,
    ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(dir, 'profile')}`, '--no-first-run', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  const address = await new Promise<string>((done, fail) => {
    let said = '';
    const late = setTimeout(() => fail(new Error(`the browser did not start: ${said.slice(-400)}`)), 90_000);
    proc!.stderr!.on('data', (d) => {
      said += String(d);
      const at = said.match(/DevTools listening on (ws:\/\/\S+)/);
      if (at) {
        clearTimeout(late);
        done(at[1]);
      }
    });
    proc!.on('exit', (code) => fail(new Error(`the browser left (${code}): ${said.slice(-400)}`)));
  });
  const targets = (await (await fetch(`http://127.0.0.1:${new URL(address).port}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
  socket = new WebSocket(targets.find((t) => t.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket!.onopen = done;
    socket!.onerror = fail;
  });
  socket.onmessage = (message) => {
    const d = JSON.parse(String(message.data));
    if (d.id) {
      const asked = waiting.get(d.id);
      waiting.delete(d.id);
      if (d.error) asked?.fail(new Error(d.error.message));
      else asked?.done(d.result as never);
    } else if (d.method === 'Runtime.exceptionThrown') {
      thrown.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    }
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
}

let pageCount = 0;
/** Opens a page and waits until it has measured itself (or, with no measuring in it, until it has loaded). */
async function open(html: string, measures = true) {
  const file = join(dir, `page-${++pageCount}.html`);
  writeFileSync(file, html);
  thrown.length = 0;
  await send('Page.navigate', { url: pathToFileURL(file).href });
  const ready = `location.pathname.endsWith('page-${pageCount}.html') && document.readyState === 'complete'` +
    (measures ? ` && (!document.querySelector('[data-wbx]') || document.documentElement.getAttribute('data-wbx-done') === 'yes')` : '');
  for (let i = 0; i < 600; i++) {
    if (await run<boolean>(ready).catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`the page never finished: ${thrown.join(' | ')}`);
}

interface Spill {
  order: string;
  box: string;
  pixels: number;
}

/** Every box of every «تصميمي» label on the pages, one box shown at a time: the dark pixels of the label outside it. */
async function spills(): Promise<{ labels: number; found: Spill[] }> {
  await send('Emulation.setEmulatedMedia', { media: 'print' });
  const found: Spill[] = [];
  const labels = await run<number>(`document.querySelectorAll('.page .wb-custom').length`);
  for (let s = 0; s < labels; s++) {
    const label = `document.querySelectorAll('.page .wb-custom')[${s}]`;
    const at = await run<{ order: string; x: number; y: number; w: number; h: number; boxes: { type: string; x: number; y: number; w: number; h: number; empty: boolean }[] }>(
      `(() => { const s = ${label}; const r = s.getBoundingClientRect(); return { order: s.dataset.order, x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height,
        boxes: [...s.querySelectorAll(':scope > .wbx')].map((b) => { const q = b.getBoundingClientRect(); return { type: b.className.split(' ')[1], x: q.left - r.left, y: q.top - r.top, w: q.width, h: q.height, empty: !b.innerHTML }; }) }; })()`
    );
    for (let i = 0; i < at.boxes.length; i++) {
      const box = at.boxes[i];
      if (box.empty) continue;
      await run(`${label}.querySelectorAll(':scope > .wbx').forEach((b, j) => { b.style.visibility = j === ${i} ? 'visible' : 'hidden'; })`);
      const shot = await send<{ data: string }>('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: { x: at.x, y: at.y, width: at.w, height: at.h, scale: 1 },
      });
      const { data, info } = await sharp(Buffer.from(shot.data, 'base64')).greyscale().raw().toBuffer({ resolveWithObject: true });
      const k = info.width / at.w;
      // A pixel and a half either way for the edges the screen smooths; the label's own outermost pixels are not looked at.
      const [left, right, top, bottom] = [(box.x - 1.5) * k, (box.x + box.w + 1.5) * k, (box.y - 1.5) * k, (box.y + box.h + 1.5) * k];
      let pixels = 0;
      for (let y = 2; y < info.height - 2; y++) {
        for (let x = 2; x < info.width - 2; x++) {
          if (data[y * info.width + x] <= 110 && (x < left || x > right || y < top || y > bottom)) pixels++;
        }
      }
      if (pixels > 3) found.push({ order: at.order, box: box.type, pixels });
    }
    await run(`${label}.querySelectorAll(':scope > .wbx').forEach((b) => { b.style.visibility = ''; })`);
  }
  await send('Emulation.setEmulatedMedia', { media: '' });
  return { labels, found };
}

// ── made-up orders: the ones that printed over their neighbours, and ordinary ones ──

const STORE = { name: 'صحة بلس', supportPhone: '0999000000', logoUrl: null };
const QR = '<svg viewBox="0 0 29 29"><path d="M4 4h7v7H4zM18 4h7v7h-7zM4 18h7v7H4z"/></svg>';
let made = 0;
function order(name: string, over: Partial<LabelView> = {}): LabelView {
  const n = ++made;
  return {
    orderId: `o${n}`, courier: 'شركة الشحن', ref: `ORD-2026-${String(n).padStart(4, '0')}`, courierCode: '7446100000000', name,
    phones: ['0933111222', '+963944333444'], place: 'دمشق — المزة، شارع المدرسة', items: [{ name: 'كريم', qty: 1 }],
    note: 'الاتصال قبل الوصول', cod: '125,000.00 SYP', qrSvg: QR,
    parcel: { lines: [{ name: 'كريم', qty: 1, shape: 'jar', main: true }], offer: null }, ...over,
  };
}
function products(names: string[]): Partial<LabelView> {
  const lines = names.map((name, i) => ({ name, qty: 1 + (i % 3), shape: 'bottle' as const, ...(i === 0 ? { main: true } : {}) }));
  return { items: lines.map((l) => ({ name: l.name, qty: l.qty })), parcel: { lines, offer: 'قطعتين + قطعة هدية' } };
}

const NAMES = [
  'حسين مصطفى حسين شمس المصطفى',
  'عبد سوسن ضحى شمس المصري سوسن',
  'محمد سوسن ياسمين مصطفى مصطفى',
];
const FIVE = [
  'مشد ضاغط طبي لشد البطن والخصر - مقاس كبير',
  'سيروم فيتامين سي لتفتيح البشرة وإزالة التصبغات',
  'شامبو مستخلص البصل لمنع تساقط الشعر وتكثيفه',
  'مرطب البشرة الأصلي التركي بخلاصة الصبار الطبيعي',
  'كريم مصحح لتشققات القدمين والكعبين السريع المفعول',
];
const WIDE = 'شش سس ضض صص '.repeat(3).trim();

const reproductions = (): LabelView[] => [
  ...NAMES.map((n) => order(n)),
  order('أم محمد', products(FIVE)),
  order('أم محمد', products([WIDE, WIDE, WIDE, WIDE, WIDE])),
  order('أم محمد', { note: '🙏'.repeat(20) }),
  order('أم محمد', { note: '🙏'.repeat(40) }),
  order(`مح${'ـ'.repeat(30)}مد`),
  order(`${'W'.repeat(20)} MMMMM`),
  order(`م${'َ'.repeat(30)}حمد`),
];
const ordinary = (): LabelView[] => [
  order('أم محمد'),
  order('محمد أحمد الحلبي', { place: 'حلب — الحمدانية، بناء رقم 12، الطابق الرابع', note: null }),
  order('رنا خليل', products(['كريم', 'سيروم الشعر'])),
];

function layout(template: TemplateName, size: SheetSize, extra?: string): WaybillLayout {
  const made = templateLayout(template, size, STORE);
  if (extra !== undefined) {
    // Words the store typed itself, in a box of their own where the support number stood.
    made.blocks = made.blocks.map((b) => (b.type === 'supportPhone' ? { ...b, type: 'text' as const, text: extra } : b));
  }
  const parsed = parseLayout(made);
  if (!parsed.ok) throw new Error(parsed.errorAr);
  return parsed.value;
}
const sheet = (labels: LabelView[], size: SheetSize, custom: WaybillLayout, over: Partial<SheetOptions> = {}) =>
  renderLabelSheet(labels, size, { store: STORE, mode: 'pdf', token: 't', stampUrl: '/x', custom, ...over });

const said = () => run<string>(`(() => { const n = document.querySelector('[data-wbx-note]'); return n.hidden ? '' : n.textContent; })()`);
const designs = () =>
  run<[string, string][]>(`[...document.querySelectorAll('.page [data-order]')].map((s) => [s.dataset.order, s.classList.contains('wb-custom') ? 'custom' : 'ready'])`);

describe.runIf(Boolean(BROWSER) || Boolean(process.env.CI))('«تصميمي» in a real browser', () => {
  beforeAll(async () => {
    expect(BROWSER, 'CI must have a Chrome to measure the waybill in').toBeTruthy();
    await start();
  }, 120_000);
  afterAll(() => {
    socket?.close();
    proc?.kill();
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* a profile file still held by the closing browser; the system clears its temporary folder */
    }
  });

  it('the look itself sees a spill: a label drawn with no measuring prints a long name past its box', async () => {
    const size = { width: 100, height: 150 };
    const label = order('أم محمد');
    const html = sheet([label], size, layout('a', size))
      // The name made far longer after the server counted it, and put on the page with nothing asking whether it fits.
      .replace(/<script>[\s\S]*<\/script>/, () =>
        '<script>document.querySelector("[data-wbx]").innerHTML = \'<div class="page">\' + document.querySelector("template").innerHTML + "</div>";' +
        'document.querySelector(".wbx-name .wb-name").textContent = "شمس ".repeat(30);</script>');
    await open(html, false);
    const { labels, found } = await spills();
    expect(labels).toBe(1);
    expect(found.map((f) => f.box)).toContain('wbx-name');
  }, SLOW);

  it.each<[TemplateName, SheetSize]>([
    ['basic', { width: 100, height: 150 }],
    ['a', { width: 100, height: 100 }],
    ['b', { width: 100, height: 100 }],
    ['a', { width: 120, height: 200 }],
    ['basic', { width: 210, height: 297 }],
    ['b', { width: 150, height: 100 }],
  ])('template «%s» on %o: no box prints outside itself, ordinary orders stay «تصميمي», the others are named', async (template, size) => {
    const usual = ordinary();
    const hard = reproductions();
    await open(sheet([...usual, ...hard], size, layout(template, size, `${'شش سس '.repeat(3)}🙏🙏🙏`)));
    expect(thrown).toEqual([]);
    const { labels, found } = await spills();
    expect(labels).toBeGreaterThanOrEqual(usual.length);
    expect(found).toEqual([]);
    const on = new Map(await designs());
    expect([...on.keys()]).toEqual([...usual, ...hard].map((l) => l.orderId));
    const refused = await run<string[]>(`[...document.querySelectorAll('template[data-wbx-refused]')].map((t) => t.dataset.wbxTry + ' ' + t.dataset.wbxRefused)`);
    for (const l of usual) expect(on.get(l.orderId), `${l.name} — refused: ${refused.join(' · ')}`).toBe('custom');
    const note = await said();
    for (const l of [...usual, ...hard]) expect(note.includes(l.ref), `${l.name} ${on.get(l.orderId)}`).toBe(on.get(l.orderId) === 'ready');
    // A pile of marks on one letter is never trusted to a box.
    expect(on.get(hard[hard.length - 1].orderId)).toBe('ready');
  }, SLOW);

  it('batches and sheets: every order once, in order, no run splits an order, and printing reports the pages’ orders', async () => {
    const size = { width: 100, height: 150, sheetWidth: 200, sheetHeight: 150 };
    const labels = Array.from({ length: 64 }, (_, i) =>
      order(i % 9 === 4 ? `${'😀'.repeat(40)}` : 'أم محمد', i % 13 === 6 ? products(Array.from({ length: 14 }, (_, n) => `منتج تجريبي رقم ${n + 1} للعناية بالبشرة`)) : {}));
    await open(sheet(labels, size, layout('a', size), { mode: 'print', stampUrl: 'http://127.0.0.1:9/none' }));
    expect(thrown).toEqual([]);
    const got = await run<{ ids: string[]; runs: { run: string; sheets: number; firsts: number; opens: boolean }[]; buttons: string[]; perPage: number; printed: string[]; waiting: number; pages: string }>(`(() => {
      const pages = [...document.querySelectorAll('.page')];
      const runs = {};
      for (const p of pages) { const r = (runs[p.dataset.run] ||= { run: p.dataset.run, sheets: 0, opens: p.firstElementChild.hasAttribute('data-wbx-ref') || p.firstElementChild.hasAttribute('data-order') }); r.sheets += p.children.length; }
      let printed = [];
      window.fetch = (url, o) => { printed = JSON.parse(o.body).orderIds; return Promise.resolve(); };
      window.dispatchEvent(new Event('beforeprint'));
      return { ids: [...document.querySelectorAll('.page [data-order]')].map((s) => s.dataset.order), runs: Object.values(runs), perPage: Math.max(...pages.map((p) => p.children.length)),
        buttons: [...document.querySelectorAll('[data-wbx-runs] button')].map((b) => b.textContent), printed, waiting: document.querySelectorAll('.wbx-probe').length,
        pages: document.querySelector('[data-wbx-pages]').textContent };
    })()`);
    const ids = labels.map((l) => l.orderId);
    expect(got.ids).toEqual(ids);
    expect(got.printed).toEqual(ids);
    expect(got.perPage).toBe(2);
    expect(got.waiting).toBe(0);
    expect(got.runs.length).toBeGreaterThan(1);
    for (const r of got.runs) {
      expect(r.sheets).toBeLessThanOrEqual(50);
      expect(r.opens, `run ${r.run} starts with an order's first label`).toBe(true);
    }
    expect(got.buttons).toHaveLength(got.runs.length);
    expect(got.buttons[0].startsWith('1–')).toBe(true);
    expect(got.buttons[got.buttons.length - 1].endsWith('–64')).toBe(true);
    expect(got.pages).toContain(String(await run<number>(`document.querySelectorAll('.page').length`)));
  }, SLOW);

  it('an order left on «أ» that is whole there is not called too long for the dots a long store name ends in', async () => {
    const size = { width: 100, height: 150 };
    const store = { ...STORE, name: 'مؤسسة الشرق الأوسط للتجارة والتسويق الإلكتروني' };
    const label = order(`${'😀'.repeat(40)}`);
    await open(renderLabelSheet([label], size, { store, mode: 'pdf', token: 't', stampUrl: '/x', custom: layout('a', size) }));
    expect((await designs()).map((d) => d[1])).toEqual(['ready']);
    expect(await run<boolean>(`(() => { const b = document.querySelector('.page .wb-brand'); return b.scrollWidth > b.clientWidth; })()`)).toBe(true);
    expect(await said()).toContain(label.ref);
    expect(await said()).not.toContain('وراجع');
  }, SLOW);

  it('letters that stand high in their box are set in its middle, not refused and not left over the box above', async () => {
    const size = { width: 100, height: 150 };
    // As a font whose letters sit high would draw it: the name pushed up inside its box.
    const html = sheet([order('أم محمد')], size, layout('a', size)).replace('</style>', '.wbx-name .wb-name { transform: translateY(-4px); }</style>');
    await open(html);
    expect((await designs()).map((d) => d[1])).toEqual(['custom']);
    expect(await run<string>(`document.querySelector('.page .wbx-name .wb-name').style.top`)).toMatch(/px$/);
    expect((await spills()).found).toEqual([]);
  }, SLOW);

  it('a browser that runs nothing prints «أ» for every order, and says «تصميمي» was not measured', async () => {
    const size = { width: 100, height: 150 };
    const labels = [...ordinary(), order(NAMES[0])];
    await open(sheet(labels, size, layout('a', size)).replace(/<script>[\s\S]*<\/script>/, ''), false);
    expect((await designs()).map((d) => d[1])).toEqual(labels.map(() => 'ready'));
    expect(await said()).toBe(NOT_MEASURED_AR);
  }, SLOW);

  it('a preview frame, where no script runs, is measured by the screen that shows it', async () => {
    const size = { width: 100, height: 150 };
    const labels = [order('أم محمد'), order(`${'😀'.repeat(40)}`)];
    await open('<!DOCTYPE html><meta charset="utf-8"><iframe sandbox="allow-same-origin" style="width:800px;height:1400px"></iframe>', false);
    await run(`new Promise((done) => { const f = document.querySelector('iframe'); f.onload = () => done(true); f.srcdoc = ${JSON.stringify(sheet(labels, size, layout('a', size)))}; })`);
    const on = await run<string[]>(`(async () => {
      const doc = document.querySelector('iframe').contentDocument;
      await new Function('doc', ${JSON.stringify(WAYBILL_FIT_JS)} + '\\nreturn wbxPage(doc);')(doc);
      return [...doc.querySelectorAll('.page [data-order]')].map((s) => (s.classList.contains('wb-custom') ? 'custom' : 'ready'));
    })()`);
    expect(on).toEqual(['custom', 'ready']);
  }, SLOW);
});
