import { z } from 'zod';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «تصميمي» — THE LAYOUT A STORE DRAWS BY HAND (the owner, 27/11: «كوستمايز»).
 *
 * What is SAVED is this structure and nothing else: which part, its box, its type size, its alignment, whether it is
 * shown, and the words of a free text. Never markup and never a stylesheet: the printed page is built from these numbers
 * by `waybill-custom.ts`, with the renderer's own escaping. The editor (GrapesJS) is only the surface that moves the
 * boxes; whatever it exports stays in the browser.
 *
 * ── THE BOX ── `x`, `y`, `w`, `h` are thousandths of the label's printable area (inside its padding), measured from the
 * top LEFT. So one layout is drawn on any paper of its orientation, and is checked again on each (`layoutProblems`).
 *
 * ── THE COURIER'S PARTS ── name, phones, address, amount and barcode: exactly one of each, never hidden, and no two
 * boxes of a layout may overlap. Their type sizes cannot be set under the floors (13 · 12 · 9 · 15 points).
 *
 * Pure: the print doors, the save door and the editor all ask this file.
 * ═══════════════════════════════════════════════════════════════════════
 */

export const GRID = 1000;
/** The smallest side of any box, in thousandths. */
export const MIN_SIDE = 5;
/** «تصميمي» is for papers of 70 mm and up, as the ready designs are; a layout is drawn on one of them. */
export const PAPER_MIN_MM = 70;
export const PAPER_MAX_MM = 300;
export const MAX_BLOCKS = 28;
export const FREE_TEXT_MAX = 120;
export const FREE_TEXT_LINES = 3;

export const ORIENTATIONS = ['tall', 'wide'] as const;
export type Orientation = (typeof ORIENTATIONS)[number];
export const ORIENTATION_AR: Readonly<Record<Orientation, string>> = Object.freeze({ tall: 'الطولي', wide: 'العرضي' });
/** Wider than it is tall is «عرضي»; a square paper takes the tall layout. */
export const orientationOf = (paper: { width: number; height: number }): Orientation => (paper.width > paper.height ? 'wide' : 'tall');

export const BLOCK_TYPES = [
  'name', 'phones', 'address', 'cod', 'barcode',
  'logo', 'storeName', 'courierName', 'ref', 'items', 'offer', 'note', 'qr', 'supportPhone', 'text', 'line',
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export const ALIGNS = ['right', 'center', 'left'] as const;
export type Align = (typeof ALIGNS)[number];

export interface BlockInfo {
  ar: string;
  /** A part the courier works from: exactly one, always shown. */
  required: boolean;
  /** How many of this kind a layout may hold. */
  most: number;
  /** Type size in points at the 100×150 scale: what a new box starts with and the range it may be set to. */
  size: { start: number; min: number; max: number } | null;
  align: boolean;
}

const info = (ar: string, size: BlockInfo['size'], over: Partial<BlockInfo> = {}): BlockInfo => ({
  ar, size, required: false, most: 1, align: size !== null, ...over,
});

export const BLOCK_INFO: Readonly<Record<BlockType, BlockInfo>> = Object.freeze({
  name: info('اسم الزبون', { start: 14, min: 13, max: 40 }, { required: true }),
  phones: info('أرقام الهاتف', { start: 17, min: 12, max: 40 }, { required: true }),
  address: info('العنوان', { start: 11, min: 9, max: 30 }, { required: true }),
  cod: info('المبلغ عند الاستلام', { start: 24, min: 15, max: 60 }, { required: true, align: false }),
  barcode: info('باركود شركة الشحن', null, { required: true }),
  logo: info('الشعار', null, { align: true }),
  storeName: info('اسم المتجر', { start: 13, min: 7, max: 40 }),
  courierName: info('اسم شركة الشحن', { start: 10, min: 7, max: 30 }),
  ref: info('رقم الطلب', { start: 10, min: 7, max: 30 }),
  items: info('المنتجات والكميات', { start: 11, min: 8, max: 24 }, { align: false }),
  offer: info('بطاقة العرض', { start: 10.5, min: 8, max: 24 }),
  note: info('ملاحظة الزبون', { start: 9, min: 7.5, max: 20 }),
  qr: info('رمز QR لرقم الطلب', null),
  supportPhone: info('رقم الاستفسار', { start: 9, min: 7, max: 24 }),
  text: info('نص حر', { start: 10, min: 7, max: 40 }, { most: 4 }),
  line: info('خط فاصل', null, { most: 8 }),
});

export const REQUIRED_BLOCKS: readonly BlockType[] = BLOCK_TYPES.filter((t) => BLOCK_INFO[t].required);

export interface LayoutBlock {
  type: BlockType;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Points; absent is the part's own starting size. */
  size?: number;
  align?: Align;
  /** An optional part kept in place and not printed. */
  hidden?: boolean;
  /** The words of a free text, and of nothing else. */
  text?: string;
}

export interface WaybillLayout {
  v: 1;
  /** The paper it was drawn on, in millimetres: its floors are checked there when it is saved. */
  paper: { width: number; height: number };
  blocks: LayoutBlock[];
}

export type ParsedLayout = { ok: true; value: WaybillLayout } | { ok: false; code: string; errorAr: string };

const whole = z.number().int();
const shape = z.strictObject({
  v: z.literal(1),
  paper: z.strictObject({ width: whole.min(PAPER_MIN_MM).max(PAPER_MAX_MM), height: whole.min(PAPER_MIN_MM).max(PAPER_MAX_MM) }),
  blocks: z
    .array(
      z.strictObject({
        type: z.string(),
        x: whole,
        y: whole,
        w: whole,
        h: whole,
        size: z.number().optional(),
        align: z.enum(ALIGNS).optional(),
        hidden: z.boolean().optional(),
        text: z.string().max(FREE_TEXT_MAX * 2).optional(),
      })
    )
    .max(MAX_BLOCKS),
});

export const overlaps = (a: LayoutBlock, b: LayoutBlock): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Every pair of shown boxes that share paper. */
export function overlappingPairs(blocks: readonly LayoutBlock[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      if (!blocks[i].hidden && !blocks[j].hidden && overlaps(blocks[i], blocks[j])) out.push([i, j]);
    }
  }
  return out;
}

/** Characters a free text may not carry: controls, line and paragraph separators, and the marks that reorder text. */
const FORBIDDEN_IN_TEXT = /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u;

/** A free text as it is kept: its lines trimmed, empty ones dropped. Null when it is not one this system prints. */
export function cleanFreeText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length || lines.length > FREE_TEXT_LINES) return null;
  if (lines.some((l) => FORBIDDEN_IN_TEXT.test(l))) return null;
  const text = lines.join('\n');
  return text.length <= FREE_TEXT_MAX ? text : null;
}

/**
 * The strict reading of a layout: the whole thing or nothing, with one Arabic sentence and a stable code for the first
 * fault. What it returns is rebuilt field by field, so nothing a caller added travels into storage. It says nothing about
 * paper sizes holding the words — that is `layoutProblems` in `waybill-custom.ts`, asked by the same doors.
 */
export function parseLayout(input: unknown): ParsedLayout {
  const fail = (code: string, errorAr: string): ParsedLayout => ({ ok: false, code, errorAr });
  const read = shape.safeParse(input);
  if (!read.success) {
    const paper = read.error.issues.some((i) => i.path[0] === 'paper');
    return paper
      ? fail('BAD_PAPER', `مقاس ورقة التصميم لازم يكون بالمليمتر، من ${PAPER_MIN_MM} لـ${PAPER_MAX_MM}.`)
      : fail('INVALID_LAYOUT', 'التصميم مش مفهوم: في خانة ناقصة أو زايدة.');
  }

  const blocks: LayoutBlock[] = [];
  for (const b of read.data.blocks) {
    if (!(BLOCK_TYPES as readonly string[]).includes(b.type)) return fail('UNKNOWN_BLOCK', 'في قطعة بالتصميم مش من قطع البوليصة.');
    const type = b.type as BlockType;
    const spec = BLOCK_INFO[type];
    if (spec.required && b.hidden) return fail('REQUIRED_LOCKED', `«${spec.ar}» ما بتنخفى: شركة الشحن بتشتغل عليها.`);
    if (b.x < 0 || b.y < 0 || b.w < MIN_SIDE || b.h < MIN_SIDE || b.x + b.w > GRID || b.y + b.h > GRID) {
      return fail('OUT_OF_PAPER', `«${spec.ar}» طالعة برّا الورقة أو مربّعها صغير كتير.`);
    }
    if (b.size !== undefined) {
      if (!spec.size) return fail('INVALID_LAYOUT', `«${spec.ar}» ما إلها حجم خط.`);
      if (b.size < spec.size.min || b.size > spec.size.max || !Number.isInteger(b.size * 2)) {
        return fail('BAD_SIZE', `حجم خط «${spec.ar}» لازم يكون من ${spec.size.min} لـ${spec.size.max}.`);
      }
    }
    if (b.align !== undefined && !spec.align) return fail('INVALID_LAYOUT', `«${spec.ar}» ما إلها محاذاة.`);
    let text: string | undefined;
    if (type === 'text') {
      const clean = cleanFreeText(b.text);
      if (clean === null) {
        return fail('BAD_TEXT', `النص الحر لازم يكون من حرف لـ${FREE_TEXT_MAX} حرف، وعلى ${FREE_TEXT_LINES} أسطر بالكتير.`);
      }
      text = clean;
    } else if (b.text !== undefined) return fail('INVALID_LAYOUT', `«${spec.ar}» ما بتقبل نص.`);
    blocks.push({
      type,
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
      ...(b.size !== undefined ? { size: b.size } : {}),
      ...(b.align !== undefined ? { align: b.align } : {}),
      ...(b.hidden ? { hidden: true } : {}),
      ...(text !== undefined ? { text } : {}),
    });
  }

  const gone = REQUIRED_BLOCKS.find((t) => !blocks.some((b) => b.type === t));
  if (gone) return fail('MISSING_REQUIRED', `«${BLOCK_INFO[gone].ar}» لازم تكون بالتصميم: شركة الشحن بتشتغل عليها.`);
  for (const type of BLOCK_TYPES) {
    const n = blocks.filter((b) => b.type === type).length;
    const spec = BLOCK_INFO[type];
    if (n > spec.most) {
      return fail('DUPLICATE_BLOCK', spec.most === 1 ? `«${spec.ar}» مكرّرة.` : `«${spec.ar}»: بالكتير ${spec.most}.`);
    }
  }

  const [pair] = overlappingPairs(blocks);
  if (pair) {
    return fail('OVERLAP', `«${BLOCK_INFO[blocks[pair[0]].type].ar}» و«${BLOCK_INFO[blocks[pair[1]].type].ar}» فوق بعض. بعّدهم.`);
  }

  return { ok: true, value: { v: 1, paper: { width: read.data.paper.width, height: read.data.paper.height }, blocks } };
}
