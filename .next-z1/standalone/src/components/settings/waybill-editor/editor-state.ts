import { BLOCK_INFO, BLOCK_TYPES, GRID, MAX_BLOCKS, MIN_SIDE, overlaps, type BlockType, type LayoutBlock, type WaybillLayout } from '@/lib/waybill-layout';

/**
 * WHAT THE EDITOR HOLDS — the layout itself, each box with a name of its own for the length of the visit. These helpers
 * are the whole arithmetic between the canvas (pixels) and the layout (thousandths); nothing here is saved.
 */

export type EditorBlock = LayoutBlock & { uid: string };

export interface Px {
  left: number;
  top: number;
  width: number;
  height: number;
}

let serial = 0;
export const withIds = (blocks: readonly LayoutBlock[]): EditorBlock[] => blocks.map((b) => ({ ...b, uid: `wb${++serial}` }));

/** The layout as it is sent: the boxes without their visit names. */
export function layoutOf(paper: { width: number; height: number }, blocks: readonly EditorBlock[]): WaybillLayout {
  return {
    v: 1,
    paper: { width: paper.width, height: paper.height },
    blocks: blocks.map((block) => {
      const { uid, ...rest } = block;
      void uid;
      return rest;
    }),
  };
}

const clampTo = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** A box held inside the paper: its size first, then its place. */
export function inside<T extends Pick<LayoutBlock, 'x' | 'y' | 'w' | 'h'>>(b: T): T {
  const w = clampTo(Math.round(b.w), MIN_SIDE, GRID);
  const h = clampTo(Math.round(b.h), MIN_SIDE, GRID);
  return { ...b, w, h, x: clampTo(Math.round(b.x), 0, GRID - w), y: clampTo(Math.round(b.y), 0, GRID - h) };
}

/** Where a box stands on the canvas, in thousandths of the printable area `area` (pixels). */
export function unitsFromPx(px: Px, area: Px): Pick<LayoutBlock, 'x' | 'y' | 'w' | 'h'> {
  return inside({
    x: ((px.left - area.left) / area.width) * GRID,
    y: ((px.top - area.top) / area.height) * GRID,
    w: (px.width / area.width) * GRID,
    h: (px.height / area.height) * GRID,
  });
}

export function pxFromUnits(b: Pick<LayoutBlock, 'x' | 'y' | 'w' | 'h'>, area: Px): Px {
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    left: r(area.left + (b.x / GRID) * area.width),
    top: r(area.top + (b.y / GRID) * area.height),
    width: r((b.w / GRID) * area.width),
    height: r((b.h / GRID) * area.height),
  };
}

/** An overlap this thin, in thousandths, is the pixels' rounding and the canvas snapping — not a choice. */
const HAIR = 6;

/**
 * A box that lands a hair over a neighbour is set against it instead: dragged, it moves back; resized, it stops there.
 * A real overlap is left as it is, to be seen and said.
 */
export function settled<T extends LayoutBlock>(box: T, others: readonly LayoutBlock[], resized: boolean): T {
  let b = box;
  for (const o of others) {
    if (o.hidden || !overlaps(b, o)) continue;
    const overY = Math.min(b.y + b.h - o.y, o.y + o.h - b.y);
    const overX = Math.min(b.x + b.w - o.x, o.x + o.w - b.x);
    if (Math.min(overX, overY) > HAIR) continue;
    if (overY <= overX) {
      const above = b.y + b.h / 2 < o.y + o.h / 2;
      if (resized) b = above ? { ...b, h: o.y - b.y } : { ...b, y: o.y + o.h, h: b.y + b.h - o.y - o.h };
      else b = { ...b, y: above ? o.y - b.h : o.y + o.h };
    } else {
      const before = b.x + b.w / 2 < o.x + o.w / 2;
      if (resized) b = before ? { ...b, w: o.x - b.x } : { ...b, x: o.x + o.w, w: b.x + b.w - o.x - o.w };
      else b = { ...b, x: before ? o.x - b.w : o.x + o.w };
    }
  }
  return b;
}

/** A moved or resized box, written back. A measure that is not a number changes nothing. */
export function moved(blocks: readonly EditorBlock[], uid: string, px: Px, area: Px): EditorBlock[] {
  if (![px.left, px.top, px.width, px.height].every(Number.isFinite)) return [...blocks];
  return blocks.map((b) => {
    if (b.uid !== uid) return b;
    const next = unitsFromPx(px, area);
    // A drag leaves the size as it was: pixels read back round a unit away and would walk it down.
    const near = (a: number, c: number) => Math.abs(a - c) <= 2;
    const sized = { w: near(next.w, b.w) ? b.w : next.w, h: near(next.h, b.h) ? b.h : next.h };
    const placed = inside({ ...b, ...next, ...sized });
    return inside(settled(placed, blocks.filter((o) => o.uid !== uid), sized.w !== b.w || sized.h !== b.h));
  });
}

export const nudged = (blocks: readonly EditorBlock[], uid: string, dx: number, dy: number): EditorBlock[] =>
  blocks.map((b) => (b.uid === uid ? inside({ ...b, x: b.x + dx, y: b.y + dy }) : b));

/** The optional parts that can still be added. */
export function addable(blocks: readonly EditorBlock[]): BlockType[] {
  if (blocks.length >= MAX_BLOCKS) return [];
  return BLOCK_TYPES.filter((t) => !BLOCK_INFO[t].required && blocks.filter((b) => b.type === t).length < BLOCK_INFO[t].most);
}

/** A new box's size in thousandths, wanted first; smaller ones are tried when the paper is full. */
const WANTED: Partial<Record<BlockType, [number, number][]>> = {
  items: [[1000, 220], [1000, 120], [600, 80]],
  note: [[1000, 70], [600, 45], [400, 35]],
  logo: [[220, 80], [160, 55]],
  qr: [[240, 150], [180, 120], [150, 105]],
  line: [[1000, 8], [400, 8]],
};
const DEFAULT_SIZES: [number, number][] = [[600, 60], [400, 45], [250, 32]];

/** The first free place for a box of this size, reading from the top. */
export function freeSpot(blocks: readonly EditorBlock[], w: number, h: number): { x: number; y: number } | null {
  const taken = blocks.filter((b) => !b.hidden);
  for (let y = 0; y + h <= GRID; y += 5) {
    for (let x = GRID - w; x >= 0; x -= 25) {
      const spot: LayoutBlock = { type: 'line', x, y, w, h };
      if (!taken.some((b) => overlaps(b, spot))) return { x, y };
    }
  }
  return null;
}

/** The layout with one more part, in the first free place; null when no size of it has a place. */
export function added(blocks: readonly EditorBlock[], type: BlockType): { blocks: EditorBlock[]; uid: string } | null {
  if (!addable(blocks).includes(type)) return null;
  for (const [w, h] of WANTED[type] ?? DEFAULT_SIZES) {
    const spot = freeSpot(blocks, w, h);
    if (!spot) continue;
    const [block] = withIds([{ type, ...spot, w, h, ...(type === 'text' ? { text: 'نص من عندك' } : {}) }]);
    return { blocks: [...blocks, block], uid: block.uid };
  }
  return null;
}

/** The layout without this part. A courier's part is never removed: the same list comes back. */
export function removed(blocks: readonly EditorBlock[], uid: string): EditorBlock[] {
  return blocks.filter((b) => b.uid !== uid || BLOCK_INFO[b.type].required);
}

/** One part's settings changed. A courier's part cannot be hidden, whoever asks. */
export function patched(blocks: readonly EditorBlock[], uid: string, patch: Partial<Pick<LayoutBlock, 'size' | 'align' | 'hidden' | 'text'>>): EditorBlock[] {
  return blocks.map((b) => {
    if (b.uid !== uid) return b;
    const next: EditorBlock = { ...b, ...patch };
    if (BLOCK_INFO[b.type].required || !next.hidden) delete next.hidden;
    return next;
  });
}
