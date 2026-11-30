import { describe, expect, it } from 'vitest';
import {
  BLOCK_INFO, BLOCK_TYPES, REQUIRED_BLOCKS, cleanFreeText, orientationOf, overlappingPairs, parseLayout, type BlockType, type LayoutBlock,
} from './waybill-layout';

/**
 * THE STRICT SCHEMA OF «تصميمي». What is saved is boxes and numbers — never markup, never a stylesheet — and every
 * guard on the courier's parts is held here with the thing it refuses.
 */

const required = (): LayoutBlock[] => [
  { type: 'name', x: 0, y: 0, w: 1000, h: 80 },
  { type: 'phones', x: 0, y: 90, w: 1000, h: 80 },
  { type: 'address', x: 0, y: 180, w: 1000, h: 120 },
  { type: 'cod', x: 0, y: 310, w: 1000, h: 140 },
  { type: 'barcode', x: 0, y: 800, w: 1000, h: 200 },
];
const layout = (blocks: unknown[] = required(), over: Record<string, unknown> = {}) => ({ v: 1, paper: { width: 100, height: 150 }, blocks, ...over });
const code = (input: unknown) => {
  const got = parseLayout(input);
  return got.ok ? 'OK' : got.code;
};
const change = (type: BlockType, patch: Record<string, unknown>) => layout(required().map((b) => (b.type === type ? { ...b, ...patch } : b)));

describe('a layout that is one', () => {
  it('is read, and rebuilt field by field in one order', () => {
    const got = parseLayout(layout([...required(), { text: '  شكراً  \n\n لطلبكم ', h: 50, w: 500, y: 500, x: 0, type: 'text', size: 9.5, align: 'center' }]));
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.value.blocks.at(-1)).toEqual({ type: 'text', x: 0, y: 500, w: 500, h: 50, size: 9.5, align: 'center', text: 'شكراً\nلطلبكم' });
    expect(Object.keys(got.value.blocks.at(-1)!)).toEqual(['type', 'x', 'y', 'w', 'h', 'size', 'align', 'text']);
    expect(Object.keys(got.value)).toEqual(['v', 'paper', 'blocks']);
  });

  it('the five parts a courier works from are the required ones, each once', () => {
    expect(REQUIRED_BLOCKS).toEqual(['name', 'phones', 'address', 'cod', 'barcode']);
    for (const t of REQUIRED_BLOCKS) expect(BLOCK_INFO[t].most).toBe(1);
  });

  it('their floors are 13 · 12 · 9 · 15 points', () => {
    expect([BLOCK_INFO.name.size!.min, BLOCK_INFO.phones.size!.min, BLOCK_INFO.address.size!.min, BLOCK_INFO.cod.size!.min]).toEqual([13, 12, 9, 15]);
  });

  it('touching edges is not overlapping', () => {
    expect(code(change('phones', { y: 80 }))).toBe('OK');
  });

  it('a wider than tall paper is «عرضي»; a square one takes the tall layout', () => {
    expect(orientationOf({ width: 150, height: 100 })).toBe('wide');
    expect(orientationOf({ width: 100, height: 150 })).toBe('tall');
    expect(orientationOf({ width: 100, height: 100 })).toBe('tall');
  });
});

describe('NEGATIVE: nothing but the structure is taken', () => {
  it.each([
    ['markup beside the blocks', layout(required(), { html: '<script>alert(1)</script>' })],
    ['a stylesheet beside the blocks', layout(required(), { css: 'body{display:none}' })],
    ['markup in a block', change('name', { html: '<img src=x onerror=alert(1)>' })],
    ['a style in a block', change('name', { style: 'color:white' })],
    ['an unknown field of the paper', layout(required(), { paper: { width: 100, height: 150, url: 'x' } })],
    ['another version', layout(required(), { v: 2 })],
    ['a box that is not a whole number', change('name', { x: 0.5 })],
    ['a box written as words', change('name', { w: '1000' })],
    ['an alignment nobody offers', change('name', { align: 'justify' })],
    ['blocks that are not a list', layout(undefined as never, { blocks: {} })],
    ['nothing', null],
    ['a string', '<div></div>'],
    ['more boxes than a label holds', layout([...required(), ...Array.from({ length: 30 }, (_, i) => ({ type: 'line', x: 0, y: 500 + i * 5, w: 1000, h: 5 }))])],
  ])('%s', (_n, input) => {
    expect(parseLayout(input).ok).toBe(false);
  });

  it.each([{ width: 69, height: 150 }, { width: 100, height: 69 }, { width: 301, height: 150 }, { width: 100.5, height: 150 }])('a design paper of %o', (paper) => {
    expect(code(layout(required(), { paper }))).toBe('BAD_PAPER');
  });

  it('a part this label does not have', () => {
    expect(code(layout([...required(), { type: 'iframe', x: 0, y: 500, w: 100, h: 100 }]))).toBe('UNKNOWN_BLOCK');
  });
});

describe('NEGATIVE: a courier’s part', () => {
  it.each(REQUIRED_BLOCKS)('«%s» cannot be deleted', (type) => {
    expect(code(layout(required().filter((b) => b.type !== type)))).toBe('MISSING_REQUIRED');
  });

  it.each(REQUIRED_BLOCKS)('«%s» cannot be hidden', (type) => {
    expect(code(change(type, { hidden: true }))).toBe('REQUIRED_LOCKED');
  });

  it.each(REQUIRED_BLOCKS)('«%s» cannot be duplicated', (type) => {
    const copy = { ...required().find((b) => b.type === type)!, y: 500, h: 100 };
    expect(code(layout([...required(), copy]))).toBe('DUPLICATE_BLOCK');
  });

  it.each(REQUIRED_BLOCKS)('«%s» cannot be covered by another part', (type) => {
    const under = required().find((b) => b.type === type)!;
    for (const other of [{ type: 'line', x: under.x, y: under.y + 1, w: 200, h: 5 }, { type: 'logo', x: under.x + under.w - 10, y: under.y, w: 10, h: 10 }]) {
      expect(code(layout([...required(), other]))).toBe('OVERLAP');
    }
  });

  it('two courier parts cannot lie on each other', () => {
    expect(code(change('phones', { y: 70 }))).toBe('OVERLAP');
  });

  it.each([
    ['name', 12.5],
    ['phones', 11.5],
    ['address', 8.5],
    ['cod', 14.5],
  ] as const)('«%s» cannot be set under its floor (%s pt)', (type, size) => {
    expect(code(change(type, { size }))).toBe('BAD_SIZE');
    expect(code(change(type, { size: size + 0.5 }))).toBe('OK');
  });

  it('a size that is not a half point, or past the ceiling', () => {
    expect(code(change('name', { size: 14.3 }))).toBe('BAD_SIZE');
    expect(code(change('name', { size: 400 }))).toBe('BAD_SIZE');
  });

  it('the barcode has no type size and no alignment to set', () => {
    expect(code(change('barcode', { size: 2 }))).toBe('INVALID_LAYOUT');
    expect(code(change('barcode', { align: 'left' }))).toBe('INVALID_LAYOUT');
  });

  it.each([{ x: -1 }, { y: -1 }, { x: 10 }, { y: 810 }, { w: 4 }, { h: 4 }])('off the paper or too small: %o', (patch) => {
    expect(code(change('barcode', patch))).toBe('OUT_OF_PAPER');
  });
});

describe('the optional parts', () => {
  it('may be hidden, and a hidden one covers nothing', () => {
    expect(code(layout([...required(), { type: 'logo', x: 0, y: 0, w: 100, h: 100, hidden: true }]))).toBe('OK');
  });

  it('two shown boxes may not share paper', () => {
    const two = [...required(), { type: 'logo', x: 0, y: 500, w: 100, h: 100 }, { type: 'qr', x: 50, y: 550, w: 100, h: 100 }];
    expect(code(layout(two))).toBe('OVERLAP');
    expect(overlappingPairs(two as LayoutBlock[])).toEqual([[5, 6]]);
  });

  it.each(BLOCK_TYPES.filter((t) => !BLOCK_INFO[t].required))('«%s»: never more than it may be', (type) => {
    const many = Array.from({ length: BLOCK_INFO[type].most + 1 }, (_, i) => ({
      type, x: 0, y: 460 + i * 30, w: 100, h: 20, ...(type === 'text' ? { text: 'كلام' } : {}),
    }));
    expect(code(layout([...required(), ...many]))).toBe('DUPLICATE_BLOCK');
  });

  it('words belong to a free text alone', () => {
    expect(code(change('name', { text: 'اسم تاني' }))).toBe('INVALID_LAYOUT');
  });
});

describe('a free text', () => {
  const text = (value: unknown) => code(layout([...required(), { type: 'text', x: 0, y: 500, w: 500, h: 100, ...(value === undefined ? {} : { text: value }) }]));

  it('is bounded in length and in lines', () => {
    expect(text('ك'.repeat(120))).toBe('OK');
    expect(text('ك'.repeat(121))).toBe('BAD_TEXT');
    expect(text('1\n2\n3')).toBe('OK');
    expect(text('1\n2\n3\n4')).toBe('BAD_TEXT');
    expect(text('ك'.repeat(500))).toBe('INVALID_LAYOUT');
  });

  it.each([undefined, '', '   ', '\n\n'])('NEGATIVE: %j is no text', (value) => {
    expect(text(value)).toBe('BAD_TEXT');
  });

  it('NEGATIVE: no control character, no mark that reorders what is read', () => {
    for (const bad of [0, 7, 9, 27, 0x2028, 0x202e, 0x2066, 0x200f]) {
      expect(cleanFreeText(`قبل${String.fromCodePoint(bad)}بعد`), String(bad)).toBeNull();
    }
    expect(cleanFreeText('<b>عادي</b> & "كلام"')).toBe('<b>عادي</b> & "كلام"');
  });
});
