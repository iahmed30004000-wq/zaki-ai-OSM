import { describe, expect, it } from 'vitest';
import { REQUIRED_BLOCKS, parseLayout } from '@/lib/waybill-layout';
import { templateLayout } from '@/lib/waybill-templates';
import { addable, added, layoutOf, moved, nudged, patched, pxFromUnits, removed, unitsFromPx, withIds } from './editor-state';

/** The editor's own arithmetic: pixels to thousandths and back, and what may be added, removed or hidden. */

const store = { name: 'متجر', supportPhone: '0911111111', logoUrl: null };
const paper = { width: 100, height: 150 };
const blocks = () => withIds(templateLayout('a', paper, store).blocks);
const area = { left: 11, top: 11, width: 470, height: 720 };
const find = (list: ReturnType<typeof blocks>, type: string) => list.find((b) => b.type === type)!;

describe('what is saved', () => {
  it('is the layout itself, with no name of the visit in it', () => {
    const layout = layoutOf(paper, blocks());
    expect(parseLayout(layout).ok).toBe(true);
    expect(JSON.stringify(layout)).not.toContain('uid');
    expect(layout).toEqual(templateLayout('a', paper, store));
  });
});

describe('pixels and thousandths', () => {
  it('go there and back', () => {
    for (const b of blocks()) {
      const got = unitsFromPx(pxFromUnits(b, area), area);
      expect(got).toEqual({ x: b.x, y: b.y, w: b.w, h: b.h });
    }
  });

  it('a box dragged off the paper is held inside it, its size kept', () => {
    const list = blocks();
    const name = find(list, 'name');
    const px = pxFromUnits(name, area);
    const out = moved(list, name.uid, { ...px, left: -400, top: 5000 }, area);
    expect(find(out, 'name')).toMatchObject({ x: 0, y: 1000 - name.h, w: name.w, h: name.h });
  });

  it('a drag does not walk the size away; a resize changes it', () => {
    const list = blocks();
    const cod = find(list, 'cod');
    const px = pxFromUnits(cod, area);
    const dragged = moved(list, cod.uid, { left: Math.round(px.left) + 30, top: Math.round(px.top), width: Math.round(px.width), height: Math.round(px.height) }, area);
    expect(find(dragged, 'cod')).toMatchObject({ w: cod.w, h: cod.h });
    const bigger = moved(list, cod.uid, { ...px, height: px.height + 72 }, area);
    expect(find(bigger, 'cod').h).toBeGreaterThanOrEqual(cod.h + 98);
  });

  it('a box set down a hair over its neighbour is set against it; a real overlap stays to be seen', () => {
    const list = withIds([
      { type: 'name', x: 0, y: 0, w: 1000, h: 100 },
      { type: 'address', x: 0, y: 110, w: 1000, h: 100 },
    ]);
    const [name, address] = list;
    const px = pxFromUnits(address, area);
    const hair = moved(list, address.uid, { ...px, top: px.top - 11 }, area);
    expect(find(hair, 'address')).toMatchObject({ y: 100, h: 100 });
    const over = moved(list, address.uid, { ...px, top: px.top - 40 }, area);
    expect(find(over, 'address').y).toBeLessThan(name.h);
    // Pulled taller by its top edge, it stops where the neighbour ends.
    const taller = moved(list, address.uid, { ...px, top: px.top - 11, height: px.height + 11 }, area);
    expect(find(taller, 'address')).toMatchObject({ y: 100, h: 110 });
  });

  it('a measure that is not a number changes nothing', () => {
    const list = blocks();
    expect(moved(list, list[0].uid, { left: NaN, top: 1, width: 1, height: 1 }, area)).toEqual(list);
  });

  it('the arrows move one box, inside the paper', () => {
    const list = blocks();
    const name = find(list, 'name');
    expect(find(nudged(list, name.uid, 0, 4), 'name').y).toBe(name.y + 4);
    expect(find(nudged(list, name.uid, -5000, 0), 'name').x).toBe(0);
  });
});

describe('NEGATIVE: a courier’s part', () => {
  it.each(REQUIRED_BLOCKS)('«%s» is never removed, hidden or added a second time', (type) => {
    const list = blocks();
    const uid = find(list, type).uid;
    expect(removed(list, uid)).toEqual(list);
    expect(find(patched(list, uid, { hidden: true }), type).hidden).toBeUndefined();
    expect(addable(list)).not.toContain(type);
    expect(added(list, type)).toBeNull();
  });
});

describe('the optional parts', () => {
  it('are removed, hidden, and added back into free room that covers nothing', () => {
    const list = blocks();
    const logo = find(list, 'logo');
    const without = removed(list, logo.uid);
    expect(without.some((b) => b.type === 'logo')).toBe(false);
    expect(find(patched(list, logo.uid, { hidden: true }), 'logo').hidden).toBe(true);
    expect(addable(without)).toContain('logo');
    const back = added(removed(without, find(without, 'items').uid), 'logo')!;
    expect(back.blocks.at(-1)!.uid).toBe(back.uid);
    expect(parseLayout(layoutOf(paper, back.blocks)).ok).toBe(true);
  });

  it('a free text starts with words, and a full paper takes no more', () => {
    const list = removed(blocks(), find(blocks(), 'items').uid);
    const roomy = blocks();
    const emptied = removed(roomy, find(roomy, 'items').uid);
    const got = added(emptied, 'text')!;
    expect(got.blocks.at(-1)).toMatchObject({ type: 'text', text: 'نص من عندك' });
    expect(parseLayout(layoutOf(paper, got.blocks)).ok).toBe(true);
    const full = withIds([{ type: 'items', x: 0, y: 0, w: 1000, h: 1000 }]);
    expect(added(full, 'text')).toBeNull();
    expect(list.length).toBeGreaterThan(0);
  });
});
