import type { SheetSize, SheetStore } from './label-sheet';
import { PT_MM } from './waybill-designs';
import { MIN_QR_MM, REFERENCE_ORDERS, barcodeMinBox, drawLayout, innerOf } from './waybill-custom';
import { BLOCK_INFO, GRID, orientationOf, type BlockType, type LayoutBlock, type WaybillLayout } from './waybill-layout';

/**
 * WHERE «صمّم بإيدك» STARTS FROM: the arrangement of «التصميم الأساسي», of «أ» or of «ب», as boxes on a given paper.
 *
 * The heights are not written down: each box is measured on that paper with the renderer itself (`drawLayout` on the
 * reference orders), so a template holds its courier's parts at the floors wherever the paper can hold them at all. The
 * parts the store switched off are still placed: the switch hides them, as on every other design.
 */

export const TEMPLATES = ['basic', 'a', 'b'] as const;
export type TemplateName = (typeof TEMPLATES)[number];

/** Millimetres between rows, and between boxes side by side. */
const GAP = 0.8;

interface Cell {
  type: BlockType;
  /** Left edge and width, in thousandths. */
  x: number;
  w: number;
  align?: LayoutBlock['align'];
  size?: number;
}

/** A row of boxes of one height. `grow` rows share what the paper has left; `drop` rows give way first, lowest first. */
interface Row {
  cells: Cell[];
  grow?: number;
  drop?: number;
  /** A fixed height in millimetres (a dividing line). */
  mm?: number;
}

const across = (type: BlockType, over: Partial<Cell> = {}): Cell => ({ type, x: 0, w: GRID, ...over });
const rule: Row = { cells: [across('line')], mm: 1 };

/** From this printable height up, the address box is laid out with three lines. */
const THREE_LINES_FROM_MM = 85;

/** The smallest height, in millimetres, this box holds the reference orders in — at its floor, or at its own size. */
function heightFor(cell: Cell, paper: SheetSize, store: SheetStore, atStartSize: boolean): number {
  const inner = innerOf(paper);
  if (cell.type === 'barcode') return barcodeMinBox(paper).height + (atStartSize ? 2 : 0.2);
  if (cell.type === 'logo') return atStartSize ? 8 : 5;
  const fits = (h: number) => {
    const block: LayoutBlock = { type: cell.type, x: cell.x, y: 0, w: cell.w, h: Math.ceil((h / inner.h) * GRID), ...(cell.size ? { size: cell.size } : {}) };
    const layout: WaybillLayout = { v: 1, paper, blocks: [block] };
    return REFERENCE_ORDERS.every((o) => drawLayout(layout, o, paper, store, undefined, { atStartSize }).tight.length === 0);
  };
  // The note's box holds a short note: one line at its floor at the least, two at its own size. A longer one moves on.
  if (cell.type === 'note') {
    const pt = atStartSize ? BLOCK_INFO.note.size!.start * Math.min(2.2, Math.max(0.72, inner.paper.base)) : BLOCK_INFO.note.size!.min;
    return (atStartSize ? 2 : 1) * pt * PT_MM * 1.3 + 1.6;
  }
  const found = () => {
    let h = 2.5;
    while (h < inner.h && !fits(h)) h += 0.5;
    return h;
  };
  // The address keeps three lines at its floor where the paper is tall enough to give them: real ones run longer than
  // the reference order's.
  if (cell.type === 'address') {
    const three = 3 * BLOCK_INFO.address.size!.min * inner.paper.floor * PT_MM * 1.3 + 0.8;
    return inner.h >= THREE_LINES_FROM_MM ? Math.max(three, found()) : found();
  }
  // The products' box wants room for a list; the pointer alone is its smallest.
  if (cell.type === 'items' && atStartSize) return Math.max(24, (BLOCK_INFO.items.size!.start * PT_MM) * 8);
  // The line that points to the contents labels is worded by the order: its smallest box keeps a little spare.
  return cell.type === 'items' ? found() + 1.5 : found();
}

/**
 * Rows laid down a column of `height` millimetres starting at `top`. Every row gets what it wants when the paper has it;
 * else the difference is shared down to the smallest that prints; rows that may go, go, before any floor is broken.
 */
function stack(rows: Row[], paper: SheetSize, store: SheetStore, top: number, height: number): LayoutBlock[] {
  const inner = innerOf(paper);
  let kept = rows.map((r) => ({
    r,
    min: r.mm ?? Math.max(...r.cells.map((c) => heightFor(c, paper, store, false))),
    want: r.mm ?? Math.max(...r.cells.map((c) => heightFor(c, paper, store, true))),
  }));
  const room = () => height - GAP * (kept.length - 1);
  const sum = (k: 'min' | 'want') => kept.reduce((s, x) => s + x[k], 0);
  while (sum('min') > room() && kept.some((x) => x.r.drop !== undefined)) {
    const first = Math.min(...kept.filter((x) => x.r.drop !== undefined).map((x) => x.r.drop!));
    const at = kept.findIndex((x) => x.r.drop === first);
    kept = kept.filter((_, i) => i !== at);
  }
  const spare = room() - sum('min');
  const asked = sum('want') - sum('min');
  const share = spare <= 0 ? 0 : asked <= spare ? 1 : spare / asked;
  const left = Math.max(0, spare - asked);
  const growing = kept.reduce((s, x) => s + (x.r.grow ?? 0), 0);
  // A paper too small for even the smallest heights: shrunk evenly, and the screen then names what does not fit.
  const squeeze = spare < 0 ? room() / sum('min') : 1;

  const out: LayoutBlock[] = [];
  let y = top;
  for (const x of kept) {
    const h = (x.min + (x.want - x.min) * share + (growing ? (left * (x.r.grow ?? 0)) / growing : 0)) * squeeze;
    // Rounded up, so a box never loses the hair that held its words; the gap between rows is wider than the rounding,
    // and the last row moves up that hair rather than give it away at the paper's foot.
    const tall = Math.max(5, (squeeze < 1 ? Math.floor : Math.ceil)((h / inner.h) * GRID));
    const gy = Math.max(0, Math.min(Math.round((y / inner.h) * GRID), GRID - tall));
    const gh = Math.min(tall, GRID - gy);
    for (const c of x.r.cells) {
      out.push({ type: c.type, x: c.x, y: gy, w: c.w, h: gh, ...(c.align ? { align: c.align } : {}), ...(c.size ? { size: c.size } : {}) });
    }
    y += h + GAP;
  }
  return out;
}

/** The width the barcode's box takes on this paper, in thousandths, and the room left beside it for the QR. */
function codesCells(paper: SheetSize): Row[] {
  const inner = innerOf(paper);
  const min = barcodeMinBox(paper).width;
  const bar = Math.min(GRID, Math.ceil(((min + 0.05) / inner.w) * GRID));
  const gap = Math.ceil((0.6 / inner.w) * GRID);
  const beside = GRID - bar - gap;
  // The barcode on the right, our QR on its left, as the waybill has always had them; else the QR goes to the top row.
  return (beside / GRID) * inner.w >= MIN_QR_MM + 0.4
    ? [{ cells: [{ type: 'barcode', x: GRID - bar, w: bar }, { type: 'qr', x: 0, w: beside }] }]
    : [{ cells: [{ type: 'barcode', x: 0, w: GRID }] }];
}

function basic(paper: SheetSize, store: SheetStore): LayoutBlock[] {
  const codes = codesCells(paper);
  const inner = innerOf(paper);
  return stack(
    [
      {
        cells: [
          { type: 'logo', x: 850, w: 150 },
          { type: 'storeName', x: 490, w: 350 },
          { type: 'courierName', x: 245, w: 235, align: 'left' },
          { type: 'ref', x: 0, w: 235, align: 'left' },
        ],
        drop: 4,
      },
      { ...rule, drop: 1 },
      { cells: [across('name')] },
      { cells: [across('phones')] },
      { cells: [across('address')] },
      { ...rule, drop: 2 },
      { cells: [across('items')], grow: 1 },
      { cells: [across('note')], drop: 5 },
      { cells: [across('cod')] },
      ...codes,
      { cells: [across('supportPhone', { align: 'center' })], drop: 3 },
    ],
    paper,
    store,
    0,
    inner.h
  );
}

function designA(paper: SheetSize, store: SheetStore): LayoutBlock[] {
  const codes = codesCells(paper);
  const inner = innerOf(paper);
  const wide = orientationOf(paper) === 'wide';
  const head: Row = {
    cells: [
      { type: 'logo', x: 860, w: 140 },
      { type: 'storeName', x: 560, w: 290 },
      { type: 'courierName', x: 280, w: 270, align: 'center' },
      { type: 'ref', x: 0, w: 270, align: 'left' },
    ],
    drop: 5,
  };
  const who: Cell[] = wide
    ? [{ type: 'name', x: 380, w: 620 }, { type: 'phones', x: 380, w: 620 }, { type: 'address', x: 380, w: 620 }]
    : [across('name'), across('phones'), across('address')];
  const rows: Row[] = [
    head,
    { ...rule, drop: 2 },
    ...who.map((c): Row => ({ cells: [c] })),
    ...(wide ? [] : [{ cells: [across('cod')] } satisfies Row]),
    // The ticket tells the packer about the gift: on a small paper it is the last row to give way.
    { cells: [across('offer', { align: 'center' })], drop: 6 },
    { cells: [across('items')], grow: 1 },
    { cells: [across('note')], drop: 4 },
    ...codes,
    { cells: [across('supportPhone', { align: 'center' })], drop: 1 },
  ];
  const out = stack(rows, paper, store, 0, inner.h);
  if (!wide) return out;
  // On a wide label the amount stands beside the recipient, as «أ» draws it — where its box can hold it there.
  const mine = out.filter((b) => b.type === 'name' || b.type === 'phones' || b.type === 'address');
  const y = Math.min(...mine.map((b) => b.y));
  const h = Math.max(...mine.map((b) => b.y + b.h)) - y;
  const beside: LayoutBlock = { type: 'cod', x: 0, y, w: 365, h };
  const alone: WaybillLayout = { v: 1, paper, blocks: [beside] };
  if (REFERENCE_ORDERS.every((o) => drawLayout(alone, o, paper, store).tight.length === 0)) return [...out, beside];
  // Else the recipient takes the width and the amount a row of its own.
  const full = rows.map((r): Row => (r.cells.length === 1 && who.some((c) => c.type === r.cells[0].type) ? { cells: [across(r.cells[0].type)] } : r));
  const at = full.findIndex((r) => r.cells[0].type === 'address') + 1;
  return stack([...full.slice(0, at), { cells: [across('cod')] }, ...full.slice(at)], paper, store, 0, inner.h);
}

function designB(paper: SheetSize, store: SheetStore): LayoutBlock[] {
  if (orientationOf(paper) === 'wide') {
    const sided = bSide(paper, store);
    const layout: WaybillLayout = { v: 1, paper, blocks: sided };
    // A wide paper too short for a column and the courier's parts beside it takes the band, as «ب» does.
    if (REFERENCE_ORDERS.every((o) => drawLayout(layout, o, paper, store).tight.length === 0)) return sided;
  }
  return bBand(paper, store);
}

/** The band across the top: the store on the right, our QR on the left. */
function bBand(paper: SheetSize, store: SheetStore): LayoutBlock[] {
  const inner = innerOf(paper);
  const qrW = Math.max(180, Math.ceil(((MIN_QR_MM + 5) / inner.w) * GRID));
  const bar = stack([{ cells: [across('barcode')] }], paper, store, 0, barcodeMinBox(paper).height + 1.5)[0];
  const body = stack(
    [
      { cells: [{ type: 'logo', x: 800, w: 200 }, { type: 'storeName', x: qrW + 20, w: 780 - qrW, align: 'center' }, { type: 'qr', x: 0, w: qrW }], drop: 3 },
      { cells: [{ type: 'courierName', x: 560, w: 440 }, { type: 'supportPhone', x: 0, w: 540, align: 'left' }], drop: 2 },
      { cells: [across('name')] },
      { cells: [across('phones')] },
      { cells: [across('address')] },
      { cells: [across('cod')] },
      { cells: [across('offer', { align: 'center' })], drop: 5 },
      { cells: [across('items')], grow: 1 },
      { cells: [across('note')], drop: 4 },
    ],
    paper,
    store,
    0,
    inner.h - (barcodeMinBox(paper).height + 1.5) - GAP
  );
  // No box for our reference: it is printed under the QR, as «ب» prints it. A paper too short for the band keeps
  // our QR beside the barcode, where its width has the room.
  const codes = body.some((b) => b.type === 'qr') ? [bar] : stack(codesCells(paper), paper, store, 0, barcodeMinBox(paper).height + 1.5);
  return [...body, ...codes.map((b) => ({ ...b, y: GRID - bar.h, h: bar.h }))];
}

/** A wide label: the store's column on the right, the courier's parts beside it, the barcode across the foot. */
function bSide(paper: SheetSize, store: SheetStore): LayoutBlock[] {
  const inner = innerOf(paper);
  const full = barcodeMinBox(paper).width;
  const side = 250;
  const mainW = GRID - side - 20;
  const barH = barcodeMinBox(paper).height + 1.5;
  const top = inner.h - barH - GAP;
  const column = stack(
    [
      { cells: [{ type: 'logo', x: GRID - side, w: side, align: 'center' }], drop: 2 },
      { cells: [{ type: 'storeName', x: GRID - side, w: side, align: 'center' }], drop: 3 },
      { cells: [{ type: 'offer', x: GRID - side, w: side, align: 'center' }], drop: 6 },
      { cells: [{ type: 'qr', x: GRID - side, w: side }], grow: 1, drop: 5 },
      { cells: [{ type: 'ref', x: GRID - side, w: side, align: 'center' }], drop: 4 },
    ],
    paper,
    store,
    0,
    top
  );
  const main = stack(
    [
      { cells: [{ type: 'courierName', x: mainW - 360, w: 360 }, { type: 'supportPhone', x: 0, w: mainW - 380, align: 'left' }], drop: 2 },
      { cells: [{ type: 'name', x: 0, w: mainW }] },
      { cells: [{ type: 'phones', x: 0, w: mainW }] },
      { cells: [{ type: 'address', x: 0, w: mainW }] },
      { cells: [{ type: 'cod', x: 0, w: mainW }] },
      { cells: [{ type: 'items', x: 0, w: mainW }], grow: 1 },
      { cells: [{ type: 'note', x: 0, w: mainW }], drop: 1 },
    ],
    paper,
    store,
    0,
    top
  );
  const barW = Math.min(GRID, Math.ceil(((full + 0.05) / inner.w) * GRID));
  const bar = stack([{ cells: [{ type: 'barcode', x: Math.floor((GRID - barW) / 2), w: barW }] }], paper, store, 0, barH)[0];
  return [...column, ...main, { ...bar, y: GRID - bar.h }];
}

/** The starting arrangement of this name on this paper. */
export function templateLayout(name: TemplateName, paper: { width: number; height: number }, store: SheetStore): WaybillLayout {
  const size = { width: paper.width, height: paper.height };
  const blocks = name === 'a' ? designA(size, store) : name === 'b' ? designB(size, store) : basic(size, store);
  return { v: 1, paper: size, blocks };
}

/** The shortest side of a paper the templates are laid out on. */
const TEMPLATE_MIN_MM = 80;

/** The paper a design of this orientation is drawn on: the printer's own, turned to it, else the usual thermal label. */
export function designPaper(orient: 'tall' | 'wide', device: { width: number; height: number }): { width: number; height: number } {
  const long = Math.max(device.width, device.height);
  const short = Math.min(device.width, device.height);
  // A square paper takes the tall layout, so it cannot stand for the wide one. A paper barely over 70 mm is too small to
  // start a design on: its templates cannot hold the courier's parts.
  if (short >= TEMPLATE_MIN_MM && long <= 300 && (long !== short || orient === 'tall')) {
    return orient === 'tall' ? { width: short, height: long } : { width: long, height: short };
  }
  return orient === 'tall' ? { width: 100, height: 150 } : { width: 150, height: 100 };
}
