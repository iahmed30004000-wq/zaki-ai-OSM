import type { DesignShow, LabelView, SheetSize, SheetStore } from './label-sheet';
import { esc, todaysBarcode } from './label-ink';
import { isTinyPaper } from './labels';
import {
  COURIER_FLOOR, LH, OUTLINE_MM, PT_MM, barHeight, barcode, clamp, cod, contentsPages, ems, lines,
  list, nameHtml, orderOf, packRows, paperOf, phoneEms, phonesHtml, pill, placeHtml, pointer, qrFigure, r2, refPart,
  single, sizesAt, splitPlace, supportPart, ticket, wrapRuns,
  type Block, type CourierKey, type DesignedOrder, type Order, type Paper, type Sizes, type TypeKey,
} from './waybill-designs';
import { BLOCK_INFO, GRID, orientationOf, ORIENTATION_AR, type BlockType, type LayoutBlock, type WaybillLayout } from './waybill-layout';
import { roomFor } from './waybill-widths';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «تصميمي» ON PAPER — a store's own layout (`waybill-layout.ts`) drawn by the ready designs' own pieces.
 *
 * Nothing here is a second renderer: every part is the block `waybill-designs.ts` draws (the same escape, the same bars,
 * the same floors, the same contents sheets), placed in the box the owner gave it.
 *
 *   NOTHING IS CUT. A part's type starts at its chosen size and steps down to its floor until its words, wrapped, fit
 *   its box. A courier's part never goes under today's floor on that paper. Items and the customer's note that do not
 *   fit their box move to the contents labels («ورقة 2 من 2»), as the ready designs do.
 *
 *   WHAT CANNOT BE PRINTED WHOLE IS NOT PRINTED IN THIS LAYOUT. `drawLayout` names the parts that did not fit; the
 *   print then keeps design «أ» for that order, and a layout whose boxes cannot hold the sample orders on a paper prints
 *   «التصميم الأساسي» there (said on the settings screen).
 *
 *   THE SUMS HERE ARE A GUESS, AND THE PAPER HAS THE LAST WORD. A server cannot know how wide a word is on the machine
 *   that prints it. The print page measures every box with its own fonts and keeps design «أ» for any order that spills
 *   (`waybill-fit.ts`). To keep that rare, a part takes the size that holds it counted letter by letter
 *   (`waybill-widths.ts`); one no size holds that way goes to the browser at its floor if the plain count holds it.
 *
 *   THE BARCODE is never narrower or shorter than the current waybill draws it on the same paper, nor shorter than the
 *   ready designs'. Its quiet zones are inside the symbol, and no other box may overlap its box.
 *
 * Pure: the print door, the save door and the editor's canvas all draw with it.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** Millimetres of height kept free inside a box: browsers round line boxes up. */
const SLACK = 0.3;
/** The width a box of words is first filled to: the browser's look asks for a little room to spare. */
const across = (w: number) => w - Math.max(0.8, w * 0.02);
/** The smallest side a QR is printed at: under this a phone camera struggles. */
export const MIN_QR_MM = 13;
/** The barcode's own frame, left and right (`.wb-bc`: a 0.4 mm rule and 0.4 mm of padding each side). */
const BAR_FRAME = 1.6;

export interface Inner {
  paper: Paper;
  /** The printable area inside the label's padding, in millimetres, from the label's padding edge. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export function innerOf(size: SheetSize): Inner {
  const paper = paperOf(size);
  return {
    paper,
    x: paper.pad,
    y: paper.pad,
    w: size.width - 2 * paper.pad - 2 * OUTLINE_MM,
    h: size.height - 2 * paper.pad - 2 * OUTLINE_MM,
  };
}

export interface BoxMm {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const boxOf = (b: LayoutBlock, inner: Inner): BoxMm => ({
  x: r2((b.x / GRID) * inner.w),
  y: r2((b.y / GRID) * inner.h),
  w: r2((b.w / GRID) * inner.w),
  h: r2((b.h / GRID) * inner.h),
});

/** The narrowest and shortest bars «تصميمي» prints on this paper. */
export function barcodeFloor(size: SheetSize): { width: number; bar: number } {
  const today = todaysBarcode(size);
  return { width: today.width, bar: Math.max(today.bar, barHeight(paperOf(size))) };
}

/** The smallest box the barcode takes on this paper, in millimetres: its bars, its number, its frame. */
export function barcodeMinBox(size: SheetSize): { width: number; height: number } {
  const floor = barcodeFloor(size);
  const paper = paperOf(size);
  const o = orderOf(REFERENCE_ORDERS[0], { name: '' });
  const chrome = barcode(o, paper, sizesAt(paper, clamp(paper.base, 0.72, 2.2), 1), floor.width + BAR_FRAME, 0).h;
  return { width: floor.width + BAR_FRAME, height: floor.bar + chrome + SLACK };
}

/** The switch of the card that turns each part off, with the meaning it has on every design. */
const SWITCH: Partial<Record<BlockType, keyof DesignShow>> = {
  storeName: 'storeName', courierName: 'courierName', ref: 'ref', items: 'items', note: 'note', qr: 'qr',
  supportPhone: 'supportPhone', offer: 'offer',
};
const isOn = (type: BlockType, show?: DesignShow) => {
  const key = SWITCH[type];
  return !key || show?.[key] !== false;
};

export interface DrawnBlock {
  /** Its place in `layout.blocks`. */
  index: number;
  type: BlockType;
  box: BoxMm;
  html: string;
}

export interface DrawnLayout {
  main: string;
  more: string[];
  blocks: DrawnBlock[];
  /** The parts whose words do not fit their box on this paper at the floor. Empty is a label that prints whole. */
  tight: BlockType[];
}

export interface DrawOptions {
  /** Do not step the type down: what a box needs at the size it was set to (the templates measure with it). */
  atStartSize?: boolean;
}

/** The sizes to try, in millimetres: from the chosen size down to the floor, half a point at a time. */
function steps(startPt: number, floorPt: number, once: boolean): number[] {
  const out: number[] = [];
  for (let p = startPt; p > floorPt + 0.001; p -= 0.5) out.push(p * PT_MM);
  if (once) return [(out[0] ?? floorPt * PT_MM)];
  out.push(floorPt * PT_MM);
  return out;
}

/** The ready designs' sizes on this paper, with some set by the box being drawn. */
function sized(paper: Paper, s: number, over: Partial<Record<TypeKey, number>> = {}): Sizes {
  const base = sizesAt(paper, s, 1);
  return { ...base, of: (k) => over[k] ?? base.of(k) };
}

interface Ctx {
  o: Order;
  paper: Paper;
  size: SheetSize;
  opts: DrawOptions;
}

/** The chosen size of a box's type in points on this paper, and the smallest it may step down to. */
function range(c: Ctx, b: LayoutBlock, courier?: CourierKey): number[] {
  const spec = BLOCK_INFO[b.type].size!;
  const floor = courier ? COURIER_FLOOR[courier] * c.paper.floor : spec.min;
  const start = Math.max(floor, (b.size ?? spec.start) * clamp(c.paper.base, 0.72, 2.2));
  return steps(start, floor, c.opts.atStartSize === true);
}

const courierZ = (c: Ctx, over: Partial<Record<TypeKey, number>> = {}) => sized(c.paper, clamp(c.paper.base, 0.72, 2.2), over);

/** The words of a part, for the careful count of their width. */
interface Words {
  text: string;
  bold: boolean;
  /** Millimetres of the part's own frame, which its words do not get. */
  frame?: number;
}

/**
 * The part at the largest size that holds it with no word broken in two, counting its words letter by letter in a width
 * with room to spare. No size holds it that way: the smallest, if the plain count holds it — whether it really does is
 * the browser's to measure.
 */
function firstFit(sizes: number[], draw: (s: number, room: number) => Block | null, box: BoxMm, words: Words): string | null {
  const holds = (got: Block | null) => (got && got.h <= box.h - SLACK ? got.html : null);
  const careful = roomFor(across(box.w), words.text, words.bold);
  const longest = Math.max(0, ...words.text.split(/\s+/).map((w) => ems(w, words.bold)));
  for (const s of sizes) {
    const got = longest * s <= careful - (words.frame ?? 0) ? holds(draw(s, careful)) : null;
    if (got !== null) return got;
  }
  return holds(draw(sizes[sizes.length - 1], box.w - SLACK));
}

const bold = (text: string, frame?: number): Words => ({ text, bold: true, frame });

/**
 * A part whose markup holds its own widest width (the courier's pill, the ticket, our reference): its height is the
 * careful count's, and its markup keeps the whole box, so the narrower count never wraps it on paper.
 */
const asWide = <T extends Block>(box: BoxMm, room: number, part: (width: number) => T): T => ({ ...part(room), html: part(box.w - SLACK).html });

const wrapped = (html: string, n: number, size: number, leading = LH): Block => ({ html, h: n * size * leading });

function name(c: Ctx, b: LayoutBlock, box: BoxMm) {
  return firstFit(range(c, b, 'name'), (s, room) => wrapped(nameHtml(c.o.l.name, s), lines(c.o.l.name, s, room, true), s), box, bold(c.o.l.name));
}

function phones(c: Ctx, b: LayoutBlock, box: BoxMm) {
  const all = c.o.l.phones.filter(Boolean);
  if (!all.length) return '';
  const longest = Math.max(1, ...all.map(phoneEms));
  const floor = courierZ(c).floorOf('phone');
  // Digits are counted wider than they are already: a phone's box needs no room to spare.
  const width = box.w - SLACK;
  return firstFit(range(c, b, 'phone'), (s) => {
    // A phone stays on one line, whole: its size follows the width of its box, never under its floor.
    const size = Math.max(floor, r2(Math.min(s, width / (longest * 1.05))));
    const tooLong = (x: string) => phoneEms(x) * size > width;
    const rows = packRows(all.map((x) => phoneEms(x) * size), width, 4);
    return wrapped(phonesHtml(all, size, tooLong), rows, size, 1.2);
  }, box, bold(''));
}

function address(c: Ctx, b: LayoutBlock, box: BoxMm) {
  const { gov, rest } = splitPlace(c.o.l.place);
  const floor = courierZ(c).floorOf('place');
  return firstFit(range(c, b, 'place'), (s, room) => {
    const placeS = Math.max(floor, r2(s * 0.87));
    const n = wrapRuns([{ text: gov, size: s, bold: true }, { text: rest ? `— ${rest}` : '', size: placeS, bold: false }], room);
    return wrapped(placeHtml(gov, rest, s, placeS), n, s);
  }, box, bold(c.o.l.place));
}

function amount(c: Ctx, b: LayoutBlock, box: BoxMm) {
  const shapes: ('stack' | 'bar')[] = box.h >= box.w * 0.45 ? ['stack', 'bar'] : ['bar', 'stack'];
  for (const s of range(c, b, 'amount')) {
    // The frame's two words follow the figure, never under what the ready designs print them at.
    const z = courierZ(c, { amount: s, codLabel: Math.max(7 * PT_MM, s * 0.32), currency: Math.max(7.5 * PT_MM, s * 0.36) });
    for (const shape of shapes) {
      // The bar's own padding is wider than the stack's: it is measured a little narrower than its box.
      const got = cod(c.o, z, box.w - SLACK - (shape === 'bar' ? 2 : 0), shape);
      // An amount broken over two lines reads as two numbers: this size does not fit.
      if (got.h <= box.h - SLACK && !got.html.includes('wb-long')) return got.html;
    }
  }
  return null;
}

function bars(c: Ctx, box: BoxMm) {
  const floor = barcodeFloor(c.size);
  if (box.w < floor.width + BAR_FRAME - 0.05) return null;
  const z = courierZ(c);
  const chrome = barcode(c.o, c.paper, z, box.w, 0).h;
  const bar = r2(box.h - chrome - SLACK);
  if (bar < floor.bar) return null;
  return barcode(c.o, c.paper, z, box.w, bar).html;
}

function qr(c: Ctx, box: BoxMm, caption: boolean) {
  const z = courierZ(c);
  const captionH = caption ? z.of('caption') * 0.85 * LH : 0;
  const side = r2(Math.min(box.w, box.h - captionH) - SLACK);
  return side >= MIN_QR_MM ? qrFigure(c.o, c.paper, z, side, caption).html : null;
}

function logo(c: Ctx, box: BoxMm) {
  const url = c.o.store.logoUrl;
  if (!url) return '';
  return box.w >= 5 && box.h >= 4 ? `<img class="logo wb-logo" src="${esc(url)}" alt="">` : null;
}

function storeName(c: Ctx, b: LayoutBlock, box: BoxMm) {
  const text = c.o.show.storeName ? c.o.store.name : '';
  if (!text) return '';
  return firstFit(range(c, b), (s, room) =>
    wrapped(`<strong class="wb-brand" style="font-size:${r2(s)}mm">${esc(text)}</strong>`, lines(text, s, room, true), s), box, bold(text));
}

function courierName(c: Ctx, b: LayoutBlock, box: BoxMm) {
  if (!c.o.l.courier) return '';
  // The pill's own sides: its rule and its padding.
  return firstFit(range(c, b), (s, room) => asWide(box, room, (w) => pill(c.o.l.courier, s, w)), box, bold(c.o.l.courier, 7));
}

function reference(c: Ctx, b: LayoutBlock, box: BoxMm) {
  return firstFit(range(c, b), (s, room) => asWide(box, room, (w) => refPart(c.o, courierZ(c, { ref: s }), w)), box, bold(c.o.l.ref));
}

function support(c: Ctx, b: LayoutBlock, box: BoxMm) {
  const phone = c.o.store.supportPhone;
  if (!phone) return '';
  const said = `للاستفسار ${phone}`;
  return firstFit(range(c, b), (s, room) => {
    const part = supportPart(c.o, courierZ(c, { foot: s }));
    return { html: part.html, h: lines(said, s, room, true) * s * LH };
  }, box, bold(said));
}

function freeText(c: Ctx, b: LayoutBlock, box: BoxMm) {
  const parts = (b.text ?? '').split('\n');
  return firstFit(range(c, b), (s, room) => {
    const n = parts.reduce((sum, p) => sum + lines(p, s, room, true), 0);
    return wrapped(`<p class="wbx-words" dir="auto" style="font-size:${r2(s)}mm">${parts.map(esc).join('<br>')}</p>`, n, s);
  }, box, bold(parts.join(' ')));
}

function noteBlock(c: Ctx, b: LayoutBlock, box: BoxMm) {
  if (!c.o.note) return '';
  const said = `ملاحظة: ${c.o.note}`;
  return firstFit(range(c, b), (s, room) => ({
    html: `<p class="wb-note" style="font-size:${r2(s)}mm"><b>ملاحظة:</b> ${esc(c.o.note!)}</p>`,
    h: lines(said, s, room, false) * s * LH + 0.9,
  }), box, { text: said, bold: false });
}

/** The note moved to the contents labels: say so in its own box. */
function noteElsewhere(c: Ctx, box: BoxMm, sheets: number) {
  const text = sheets > 1 ? 'ملاحظة الزبون بالأوراق التالية' : 'ملاحظة الزبون بالورقة الثانية';
  const s = 7.5 * PT_MM;
  return lines(text, s, box.w - SLACK, true) * s * LH <= box.h - SLACK
    ? `<p class="wb-elsewhere" style="font-size:${r2(s)}mm">${text}</p>`
    : null;
}

/**
 * The offer ticket in its own box. With several lines it names the product it belongs to: in the ready designs it stands
 * beside the main product, and a box of its own must not leave the packer guessing.
 */
function offerTicket(c: Ctx, b: LayoutBlock, box: BoxMm) {
  const { offer, ticketAt, list: all } = c.o;
  if (!offer) return '';
  const text = all.length > 1 ? `${offer} — ${all[ticketAt].name}` : offer;
  return firstFit(range(c, b), (s, room) => {
    const got = asWide(box, room, (w) => ticket(text, courierZ(c, { offer: s }), w));
    return got.w <= room ? got : null;
  }, box, bold(text));
}

/** The paper as the contents' own pieces should see this box: they arrange themselves by its shape. */
const boxPaper = (paper: Paper, box: BoxMm): Paper => ({
  ...paper,
  orient: box.h >= box.w * 0.8 ? 'tall' : box.w >= box.h * 1.15 ? 'wide' : 'square',
});

/** The parcel's own words, to size its room by. */
const wordsOf = (o: Order) => o.list.map((x) => `${x.name} ${x.variant ?? ''}`).join(' ');

/** The scales the contents are tried at: from the chosen size down to the ready designs' floor. */
function itemScales(c: Ctx, b: LayoutBlock): number[] {
  const spec = BLOCK_INFO.items.size!;
  const start = clamp((c.paper.base * (b.size ?? spec.start)) / spec.start, 0.72, 2.2);
  const out: number[] = [];
  for (let s = start; s > 0.72; s = r2(s - 0.03)) out.push(s);
  out.push(0.72);
  return c.opts.atStartSize ? [out[0]] : out;
}

function contents(c: Ctx, b: LayoutBlock, box: BoxMm, o: Order): string | null {
  const paper = boxPaper(c.paper, box);
  const draw = (s: number, room: number) => {
    const z = sizesAt(c.paper, s, 1);
    return (o.list.length === 1 ? single(o, paper, z, room, box.h - SLACK) : null) ?? list(o, paper, z, room, box.h - SLACK);
  };
  const careful = roomFor(across(box.w), wordsOf(o), true);
  const scales = itemScales(c, b);
  for (const s of scales) {
    const got = draw(s, careful);
    if (got) return got.html;
  }
  // As for every part (`firstFit`): the plain count at the smallest scale, for the browser to measure.
  return draw(scales[scales.length - 1], box.w - SLACK)?.html ?? null;
}

const SECTION_CLASS = 'label wb wb-custom';

/** One order on this layout: every box's markup, the contents labels that follow, and the parts that did not fit. */
export function drawLayout(
  layout: WaybillLayout,
  label: LabelView,
  size: SheetSize,
  store: SheetStore,
  show?: DesignShow,
  opts: DrawOptions = {}
): DrawnLayout {
  const inner = innerOf(size);
  const o = orderOf(label, store, show);
  const c: Ctx = { o, paper: inner.paper, size, opts };
  const shown = layout.blocks.map((b, index) => ({ b, index, box: boxOf(b, inner) })).filter((x) => !x.b.hidden && isOn(x.b.type, show));
  const find = (type: BlockType) => shown.find((x) => x.b.type === type);
  const html = new Map<number, string>();
  const tight: BlockType[] = [];
  const put = (x: { b: LayoutBlock; index: number }, got: string | null) => {
    if (got === null) tight.push(x.b.type);
    else html.set(x.index, got);
  };

  // The ticket first: where it is drawn decides what the list beside it says.
  const offerAt = find('offer');
  const noTicket: Order = { ...o, offer: null, ticketAt: -1 };
  const ticketHtml = offerAt ? offerTicket(c, offerAt.b, offerAt.box) : null;
  const ticketPlaced = offerAt !== undefined && ticketHtml !== null;
  // A layout with no ticket box prints no ticket; one whose box is too small for it puts it beside the main product.
  const listed = !offerAt || ticketPlaced ? noTicket : o;

  const itemsAt = find('items');
  const itemsHtml = itemsAt && o.list.length ? contents(c, itemsAt.b, itemsAt.box, listed) : '';
  const listLeaves = itemsAt !== undefined && itemsHtml === null;
  if (offerAt) put(offerAt, ticketPlaced ? ticketHtml : itemsAt ? '' : null);

  const noteAt = find('note');
  const noteDrawn = noteAt ? noteBlock(c, noteAt.b, noteAt.box) : '';
  const noteLeaves = noteAt !== undefined && noteDrawn === null;

  // The contents labels, exactly as the ready designs make them; the ticket stands beside its product there.
  const sheetOrder: Order = listLeaves ? (offerAt ? o : noTicket) : { ...o, list: [], offer: null, ticketAt: -1 };
  const narrower = { ...inner.paper, iw: roomFor(across(inner.paper.iw), `${wordsOf(sheetOrder)} ${noteLeaves ? o.note : ''}`, true) };
  const more = listLeaves || noteLeaves ? contentsPages(sheetOrder, narrower, noteLeaves).map((p) => p.html) : [];

  if (itemsAt) {
    if (!listLeaves) put(itemsAt, itemsHtml);
    else {
      const z = sizesAt(inner.paper, 0.72, 1);
      put(itemsAt, more.length ? pointer(o, z, itemsAt.box.w - SLACK, itemsAt.box.h - SLACK, more.length)?.html ?? null : null);
    }
  }
  if (noteAt) put(noteAt, !noteLeaves ? noteDrawn : more.length ? noteElsewhere(c, noteAt.box, more.length) : null);

  // Our reference is printed under the QR when no box of its own carries it, as every other design's QR does.
  const refPrinted = find('ref') !== undefined;
  for (const x of shown) {
    const { b, box } = x;
    switch (b.type) {
      case 'name': put(x, name(c, b, box)); break;
      case 'phones': put(x, phones(c, b, box)); break;
      case 'address': put(x, address(c, b, box)); break;
      case 'cod': put(x, amount(c, b, box)); break;
      case 'barcode': put(x, bars(c, box)); break;
      case 'qr': put(x, qr(c, box, !refPrinted)); break;
      case 'logo': put(x, logo(c, box)); break;
      case 'storeName': put(x, storeName(c, b, box)); break;
      case 'courierName': put(x, courierName(c, b, box)); break;
      case 'ref': put(x, reference(c, b, box)); break;
      case 'supportPhone': put(x, support(c, b, box)); break;
      case 'text': put(x, freeText(c, b, box)); break;
      case 'line': put(x, box.w >= box.h ? '<span class="wbx-rule-across"></span>' : '<span class="wbx-rule-down"></span>'); break;
      default: break; // items, offer and note are drawn above
    }
  }

  const blocks: DrawnBlock[] = shown.map((x) => ({ index: x.index, type: x.b.type, box: x.box, html: html.get(x.index) ?? '' }));
  const body = shown.map((x) => blockHtml(x.b, x.box, inner, html.get(x.index) ?? '')).join('');
  return {
    main: `<section class="${SECTION_CLASS} wb-${inner.paper.orient}" data-order="${esc(label.orderId)}">${body}</section>`,
    more,
    blocks,
    tight: [...new Set(tight)],
  };
}

/** One box on the label. Nothing in it is clipped: a measure a hair short shows, it does not cut. */
export function blockHtml(b: LayoutBlock, box: BoxMm, inner: Inner, content: string): string {
  return (
    `<div class="wbx wbx-${b.type}${b.align ? ` wbx-to-${b.align}` : ''}" ` +
    `style="left:${r2(inner.x + box.x)}mm;top:${r2(inner.y + box.y)}mm;width:${box.w}mm;height:${box.h}mm">${content}</div>`
  );
}

/** The order on this layout, or null when a part of it cannot be printed whole there. */
export function customOrder(
  layout: WaybillLayout,
  label: LabelView,
  size: SheetSize,
  store: SheetStore,
  show?: DesignShow
): DesignedOrder | null {
  const drawn = drawLayout(layout, label, size, store, show);
  return drawn.tight.length ? null : { main: drawn.main, more: drawn.more };
}

/** The stylesheet «تصميمي» adds to the ready designs' (`designCss`). Black on white, like theirs. */
export const CUSTOM_CSS = `  /* The same widths on the screen that measures and on the paper that prints. */
  .label.wb.wb-custom { display: block; position: relative; text-rendering: geometricPrecision; }
  /* Where the browser draws a label to measure it, unseen. */
  .wbx-probe { position: fixed; top: 0; left: 0; visibility: hidden; }
  [data-wbx-runs][hidden] { display: none; }
  .wb-custom > .wbx { position: absolute; display: flex; flex-direction: column; justify-content: center; min-width: 0;
                      overflow-wrap: anywhere; text-align: right; }
  .wbx-to-center { text-align: center; }
  .wbx-to-left { text-align: left; }
  .wbx .wb-phones { justify-content: flex-end; width: 100%; }
  .wbx-to-center .wb-phones { justify-content: center; }
  .wbx-to-left .wb-phones { justify-content: flex-start; }
  .wbx .wb-brand { white-space: normal; overflow: visible; }
  .wbx > .wb-pill, .wbx > .wb-ticket { align-self: flex-start; }
  .wbx-to-center > .wb-pill, .wbx-to-center > .wb-ticket { align-self: center; }
  .wbx-to-left > .wb-pill, .wbx-to-left > .wb-ticket { align-self: flex-end; }
  .wbx-ref > .wb-ref { display: block; }
  .wbx-cod > .wb-cod { height: 100%; justify-content: center; align-content: center; }
  .wbx-cod > .wb-cod-bar { justify-content: space-between; }
  .wbx-barcode > .wb-bc { width: 100%; }
  .wbx-qr { align-items: center; }
  .wbx-logo > .wb-logo { width: 100%; height: 100%; object-position: right center; }
  .wbx-logo.wbx-to-center > .wb-logo { object-position: center; }
  .wbx-logo.wbx-to-left > .wb-logo { object-position: left center; }
  .wbx-words { font-weight: bold; }
  .wbx-rule-across { display: block; width: 100%; border-top: 0.5mm solid #000; }
  .wbx-rule-down { display: block; align-self: center; height: 100%; border-left: 0.5mm solid #000; }
`;

// ── does a layout hold on a paper? ──────────────────────────────────────

const REFERENCE_WHO = {
  courier: 'شركة التوصيل السريع',
  ref: 'ORD-2026-00000',
  courierCode: '7446100000000',
  qrSvg: '<svg viewBox="0 0 29 29"></svg>',
} as const;

/** 104 pieces of the longest unit word: the line that points to the contents labels at its longest. */
const REFERENCE_LINES = Array.from({ length: 10 }, (_, i) => ({
  name: `منتج تجريبي رقم ${i + 1} للعناية بالبشرة`,
  qty: i === 0 ? 95 : 1,
  shape: 'jar' as const,
  ...(i === 0 ? { main: true } : {}),
}));

/**
 * THE ORDERS EVERY LAYOUT MUST BE ABLE TO PRINT WHOLE ON ITS PAPER — made up, never a customer's. One product with its
 * offer; and ten products with a long name, two phones, a long address (some hundred and twenty letters, as the long ones
 * run), a seven-figure amount and a note.
 */
export const REFERENCE_ORDERS: readonly LabelView[] = [
  {
    ...REFERENCE_WHO,
    orderId: 'reference-1',
    name: 'أم محمد',
    phones: ['0900000000'],
    place: 'دمشق — المزة، شارع تجريبي، بناء 1',
    items: [{ name: 'منتج تجريبي', qty: 3 }],
    note: 'الاتصال قبل الوصول',
    cod: '25.00 USD',
    parcel: { lines: [{ name: 'منتج تجريبي', qty: 3, shape: 'bottle', main: true }], offer: 'قطعتين + قطعة هدية' },
  },
  {
    ...REFERENCE_WHO,
    orderId: 'reference-2',
    name: 'نور الهدى عبد الكريم الحلبي',
    phones: ['0900 000 000', '+963900000001'],
    place: 'ريف دمشق — صحنايا، الشارع العام، مقابل الصيدلية الكبيرة، خلف المدرسة الثانوية، بناء رقم 12، الطابق الرابع، الباب الأيسر',
    items: REFERENCE_LINES.map((l) => ({ name: l.name, qty: l.qty })),
    note: 'الاتصال قبل الوصول بساعة، والتسليم بعد الظهر فقط لو سمحتم',
    cod: '1,250,000.00 SYP',
    parcel: { lines: REFERENCE_LINES, offer: 'قطعتين + قطعة هدية' },
  },
];

/** The parts of this layout that cannot hold the reference orders on this paper, at the floors. Empty: it prints. */
export function layoutProblems(layout: WaybillLayout, size: SheetSize, store: SheetStore, show?: DesignShow): BlockType[] {
  return [...new Set(REFERENCE_ORDERS.flatMap((l) => drawLayout(layout, l, size, store, show).tight))];
}

/** Why a layout does not print on this paper, in one sentence that says what to do. */
export function problemsAr(tight: BlockType[], size: SheetSize): string {
  const named = tight.map((t) => `«${BLOCK_INFO[t].ar}»`).join('، ');
  let least = '';
  if (tight.includes('barcode')) {
    const min = barcodeMinBox(size);
    least = ` (مربّع الباركود لازم يكون على الأقل ${Math.ceil(min.width)} مم عرض و${Math.ceil(min.height)} مم طول)`;
  }
  return `على ورقة ${size.width}×${size.height} مم ما بيوسع بأصغر خط مسموح: ${named}. كبّر المربّع أو صغّر خطّه${least}.`;
}

export type CustomPick = { layout: WaybillLayout } | { why: { code: string; errorAr: string } };

/** Which of a store's layouts this paper prints, or why it prints «التصميم الأساسي» instead. */
export function pickLayout(
  layouts: Partial<Record<'tall' | 'wide', WaybillLayout>> | undefined,
  size: SheetSize,
  store: SheetStore,
  show?: DesignShow
): CustomPick {
  const basic = 'فبينطبع عليه «التصميم الأساسي»';
  if (isTinyPaper(size.width, size.height)) {
    return { why: { code: 'TINY_PAPER', errorAr: `هالمقاس صغير (أقل من 70 مم)، ${basic}؛ «تصميمي» بيطلع من 70×70 مم وطالع.` } };
  }
  const orient = orientationOf(size);
  const layout = layouts?.[orient];
  if (!layout) {
    return { why: { code: 'NO_LAYOUT', errorAr: `ما في «تصميمي» محفوظ للورق ${ORIENTATION_AR[orient]}، ${basic}. افتح «صمّم بإيدك» واحفظ تصميم ${ORIENTATION_AR[orient]}.` } };
  }
  const tight = layoutProblems(layout, size, store, show);
  if (tight.length) {
    return { why: { code: 'LAYOUT_TOO_SMALL', errorAr: `هون بينطبع «التصميم الأساسي» بدل تصميمك ${ORIENTATION_AR[orient]}. ${problemsAr(tight, size)}` } };
  }
  return { layout };
}
